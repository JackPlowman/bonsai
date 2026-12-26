use std::path::{Path, PathBuf};

use tauri::State;
use tokio::task::JoinSet;

use crate::commands::normalize_path;
use crate::db::Database;
use crate::error::AppError;
use crate::git::GitRunner;
use crate::models::{RepoRecord, UserSettings};
use crate::watcher::RepoWatcher;

/// Resolve the Git repository root for `path` and normalize it via `dunce::canonicalize`.
pub async fn resolve_repo_root(path: &Path) -> Result<String, AppError> {
    if !path.exists() {
        return Err(AppError::Validation(format!(
            "Path does not exist: '{}'",
            path.display()
        )));
    }

    let search_dir = if path.is_file() {
        path.parent().ok_or_else(|| {
            AppError::Validation(format!("Invalid file path: '{}'", path.display()))
        })?
    } else {
        path
    };

    let toplevel = GitRunner::run_checked(search_dir, &["rev-parse", "--show-toplevel"])
        .await
        .map_err(|_| {
            AppError::Validation(format!(
                "'{}' is not inside a Git repository",
                path.display()
            ))
        })?;

    normalize_path(Path::new(&toplevel))
}

/// Auto-detect the default base branch for a repository:
/// 1. `refs/remotes/origin/HEAD`
/// 2. Local `main` branch
/// 3. Local `master` branch
/// 4. Current checked-out branch (`git branch --show-current`)
pub async fn detect_base_branch(repo_root: &Path) -> Result<String, AppError> {
    if let Ok(symref) = GitRunner::run_checked(
        repo_root,
        &["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"],
    )
    .await
    {
        if let Some(branch) = symref.strip_prefix("refs/remotes/origin/") {
            if !branch.is_empty() {
                return Ok(branch.to_string());
            }
        }
    }

    for candidate in ["main", "master"] {
        let ref_name = format!("refs/heads/{candidate}");
        if GitRunner::run_checked(repo_root, &["show-ref", "--verify", "--quiet", &ref_name])
            .await
            .is_ok()
        {
            return Ok(candidate.to_string());
        }
    }

    let current = GitRunner::run_checked(repo_root, &["branch", "--show-current"]).await?;
    if !current.is_empty() {
        return Ok(current);
    }

    Ok("main".to_string())
}

pub fn repo_display_name(repo_root: &str) -> String {
    Path::new(repo_root)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| repo_root.to_string())
}

pub async fn add_repo_impl(path: &str, db: &Database) -> Result<RepoRecord, AppError> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Repository path cannot be empty".to_string(),
        ));
    }

    let normalized_root = resolve_repo_root(Path::new(trimmed)).await?;
    let base_branch = detect_base_branch(Path::new(&normalized_root)).await?;
    let name = repo_display_name(&normalized_root);

    db.insert_repo(name, normalized_root, base_branch).await
}

/// Validate multiple tracked repositories concurrently using `tokio::task::JoinSet`.
pub async fn check_repos_accessible(repos: Vec<RepoRecord>) -> Vec<(String, bool)> {
    let mut set = JoinSet::new();
    for repo in repos {
        set.spawn(async move {
            let valid = resolve_repo_root(&PathBuf::from(&repo.path)).await.is_ok();
            (repo.id, valid)
        });
    }

    let mut results = Vec::new();
    while let Some(joined) = set.join_next().await {
        if let Ok(item) = joined {
            results.push(item);
        }
    }
    results
}

#[tauri::command]
pub async fn add_repo(
    path: String,
    db: State<'_, Database>,
    watcher: State<'_, RepoWatcher>,
) -> Result<RepoRecord, AppError> {
    let record = add_repo_impl(&path, &db).await?;
    let _ = watcher.watch_repo(&record.id, Path::new(&record.path));
    Ok(record)
}

#[tauri::command]
pub async fn remove_repo(
    repo_id: String,
    db: State<'_, Database>,
    watcher: State<'_, RepoWatcher>,
) -> Result<(), AppError> {
    watcher.unwatch_repo(&repo_id);
    db.delete_repo(repo_id).await
}

#[tauri::command]
pub async fn list_repos(db: State<'_, Database>) -> Result<Vec<RepoRecord>, AppError> {
    db.list_repos().await
}

#[tauri::command]
pub async fn update_repo_base_branch(
    repo_id: String,
    base_branch: String,
    db: State<'_, Database>,
) -> Result<RepoRecord, AppError> {
    let trimmed = base_branch.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Base branch cannot be empty".to_string(),
        ));
    }
    db.update_repo_base_branch(repo_id, trimmed.to_string())
        .await
}

#[tauri::command]
pub async fn get_settings(db: State<'_, Database>) -> Result<UserSettings, AppError> {
    db.get_settings().await
}

#[tauri::command]
pub async fn update_settings(
    settings: UserSettings,
    db: State<'_, Database>,
) -> Result<UserSettings, AppError> {
    if settings.stale_threshold_days == 0 {
        return Err(AppError::Validation(
            "Stale threshold must be at least 1 day".to_string(),
        ));
    }
    db.update_settings(settings).await
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn init_repo_with_branch(dir: &Path, branch: &str) {
        GitRunner::run_checked(dir, &["init", "-b", branch])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["config", "user.email", "test@bonsai.local"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["config", "user.name", "Bonsai Test"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["config", "commit.gpgsign", "false"])
            .await
            .unwrap();
        std::fs::write(dir.join("README.md"), "# test\n").unwrap();
        GitRunner::run_checked(dir, &["add", "README.md"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["commit", "-m", "initial"])
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn add_repo_resolves_nested_dir_and_normalizes() {
        let temp = tempfile::tempdir().unwrap();
        init_repo_with_branch(temp.path(), "main").await;
        let nested = temp.path().join("src").join("nested");
        std::fs::create_dir_all(&nested).unwrap();

        let db = Database::open_in_memory().unwrap();
        let added = add_repo_impl(&nested.to_string_lossy(), &db).await.unwrap();

        assert!(!added.path.starts_with(r"\\?\"));
        assert_eq!(added.base_branch, "main");
        assert_eq!(added.path, normalize_path(temp.path()).unwrap());

        let listed = db.list_repos().await.unwrap();
        assert_eq!(listed.len(), 1);
    }

    #[tokio::test]
    async fn add_repo_rejects_non_git_directory() {
        let temp = tempfile::tempdir().unwrap();
        let db = Database::open_in_memory().unwrap();

        let result = add_repo_impl(&temp.path().to_string_lossy(), &db).await;
        assert!(matches!(result, Err(AppError::Validation(_))));
    }

    #[tokio::test]
    async fn detect_base_branch_prefers_origin_head_then_master() {
        let temp = tempfile::tempdir().unwrap();
        init_repo_with_branch(temp.path(), "master").await;
        assert_eq!(detect_base_branch(temp.path()).await.unwrap(), "master");

        GitRunner::run_checked(temp.path(), &["branch", "trunk"])
            .await
            .unwrap();
        GitRunner::run_checked(
            temp.path(),
            &["update-ref", "refs/remotes/origin/trunk", "HEAD"],
        )
        .await
        .unwrap();
        GitRunner::run_checked(
            temp.path(),
            &[
                "symbolic-ref",
                "refs/remotes/origin/HEAD",
                "refs/remotes/origin/trunk",
            ],
        )
        .await
        .unwrap();

        assert_eq!(detect_base_branch(temp.path()).await.unwrap(), "trunk");
    }

    #[tokio::test]
    async fn concurrent_repo_checks_return_expected_status() {
        let repo_dir = tempfile::tempdir().unwrap();
        init_repo_with_branch(repo_dir.path(), "main").await;
        let non_repo = tempfile::tempdir().unwrap();

        let db = Database::open_in_memory().unwrap();
        let valid_repo = add_repo_impl(&repo_dir.path().to_string_lossy(), &db)
            .await
            .unwrap();
        let bad_repo = db
            .insert_repo(
                "missing".to_string(),
                non_repo.path().to_string_lossy().into_owned(),
                "main".to_string(),
            )
            .await
            .unwrap();

        let results = check_repos_accessible(vec![valid_repo.clone(), bad_repo.clone()]).await;
        assert_eq!(results.len(), 2);
        assert!(results.contains(&(valid_repo.id, true)));
        assert!(results.contains(&(bad_repo.id, false)));
    }
}
