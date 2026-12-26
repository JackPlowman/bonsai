use std::collections::HashMap;
use std::path::Path;

use crate::error::AppError;
use crate::git::branches::scan_repository;
use crate::git::GitRunner;
use crate::models::{
    BranchInfo, DeleteBranchOutcome, DeleteBranchRequest, DeleteBranchesResult, RepoRecord,
    RestoredBranch,
};

/// Hard deletion safety guard enforced in Rust (mirrored in React UI).
///
/// Blocks deleting:
/// - the repository's base branch
/// - the currently checked-out branch (`is_current`)
/// - any branch attached to a dirty worktree (even if `force` is requested)
/// - any branch attached to a worktree without explicit `remove_worktree: true`
pub fn check_deletion_guard(branch: &BranchInfo, remove_worktree: bool) -> Result<(), AppError> {
    if branch.is_base {
        return Err(AppError::SafetyGuard(format!(
            "Cannot delete base branch '{}'",
            branch.name
        )));
    }
    if branch.is_current {
        return Err(AppError::SafetyGuard(format!(
            "Cannot delete currently checked-out branch '{}'",
            branch.name
        )));
    }
    if branch.worktree_dirty || branch.uncommitted_count > 0 {
        return Err(AppError::SafetyGuard(format!(
            "Cannot delete branch '{}' because its linked worktree has {} uncommitted change(s)",
            branch.name, branch.uncommitted_count
        )));
    }
    if let Some(wt_path) = &branch.worktree_path {
        if !remove_worktree {
            return Err(AppError::SafetyGuard(format!(
                "Branch '{}' is attached to worktree '{}' — enable worktree removal to delete both",
                branch.name, wt_path
            )));
        }
    }
    Ok(())
}

/// Validate a Git commit SHA (`7..=40` hex characters).
pub fn is_valid_commit_sha(sha: &str) -> bool {
    let len = sha.len();
    (7..=40).contains(&len) && sha.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Validate a branch name for creation/deletion commands.
pub fn validate_branch_name(name: &str) -> Result<(), AppError> {
    if name.is_empty()
        || name.starts_with('-')
        || name.contains("..")
        || name.contains(' ')
        || name.chars().any(|c| c.is_control())
    {
        return Err(AppError::Validation(format!(
            "Invalid branch name '{name}'"
        )));
    }
    Ok(())
}

pub async fn delete_branches_impl(
    repo: &RepoRecord,
    stale_threshold_days: u32,
    requests: Vec<DeleteBranchRequest>,
) -> Result<DeleteBranchesResult, AppError> {
    let scan = scan_repository(repo, stale_threshold_days).await?;
    let by_name: HashMap<String, BranchInfo> = scan
        .branches
        .into_iter()
        .map(|b| (b.name.clone(), b))
        .collect();
    let repo_root = Path::new(&repo.path);

    let mut outcomes = Vec::with_capacity(requests.len());

    for req in requests {
        if let Err(err) = validate_branch_name(&req.name) {
            outcomes.push(DeleteBranchOutcome {
                name: req.name,
                deleted: false,
                tip_sha: None,
                removed_worktree: None,
                error: Some(err.to_string()),
            });
            continue;
        }

        let Some(branch) = by_name.get(&req.name) else {
            outcomes.push(DeleteBranchOutcome {
                name: req.name,
                deleted: false,
                tip_sha: None,
                removed_worktree: None,
                error: Some("Branch not found".to_string()),
            });
            continue;
        };

        if let Err(err) = check_deletion_guard(branch, req.remove_worktree) {
            outcomes.push(DeleteBranchOutcome {
                name: req.name,
                deleted: false,
                tip_sha: None,
                removed_worktree: None,
                error: Some(err.to_string()),
            });
            continue;
        }

        let tip_sha = branch.last_commit_sha.clone();
        let mut removed_worktree: Option<String> = None;

        if req.remove_worktree {
            if let Some(wt_path) = &branch.worktree_path {
                // Never pass --force to `git worktree remove`
                if let Err(err) =
                    GitRunner::run_checked(repo_root, &["worktree", "remove", wt_path]).await
                {
                    outcomes.push(DeleteBranchOutcome {
                        name: req.name,
                        deleted: false,
                        tip_sha: Some(tip_sha),
                        removed_worktree: None,
                        error: Some(err.to_string()),
                    });
                    continue;
                }
                removed_worktree = Some(wt_path.clone());
            }
        }

        let flag = if req.force { "-D" } else { "-d" };
        match GitRunner::run_checked(repo_root, &["branch", flag, "--", &req.name]).await {
            Ok(_) => outcomes.push(DeleteBranchOutcome {
                name: req.name,
                deleted: true,
                tip_sha: Some(tip_sha),
                removed_worktree,
                error: None,
            }),
            Err(err) => outcomes.push(DeleteBranchOutcome {
                name: req.name,
                deleted: false,
                tip_sha: Some(tip_sha),
                removed_worktree,
                error: Some(err.to_string()),
            }),
        }
    }

    Ok(DeleteBranchesResult { outcomes })
}

pub async fn restore_branch_impl(
    repo: &RepoRecord,
    name: &str,
    sha: &str,
) -> Result<RestoredBranch, AppError> {
    let trimmed_name = name.trim();
    let trimmed_sha = sha.trim();
    validate_branch_name(trimmed_name)?;
    if !is_valid_commit_sha(trimmed_sha) {
        return Err(AppError::Validation(format!(
            "Invalid commit SHA '{trimmed_sha}'"
        )));
    }

    let repo_root = Path::new(&repo.path);
    GitRunner::run_checked(repo_root, &["branch", "--", trimmed_name, trimmed_sha]).await?;

    Ok(RestoredBranch {
        name: trimmed_name.to_string(),
        sha: trimmed_sha.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use proptest::prelude::*;

    use super::*;
    use crate::models::BranchStatus;

    fn sample_branch(name: &str) -> BranchInfo {
        BranchInfo {
            name: name.to_string(),
            is_current: false,
            is_base: false,
            upstream: None,
            upstream_gone: false,
            ahead: 0,
            behind: 0,
            last_commit_sha: "0123456789abcdef0123456789abcdef01234567".to_string(),
            last_commit_date: "1 hour ago".to_string(),
            last_commit_timestamp: 1_700_000_000,
            last_commit_subject: "commit".to_string(),
            status: BranchStatus::Merged,
            is_stale: false,
            worktree_path: None,
            worktree_dirty: false,
            uncommitted_count: 0,
        }
    }

    async fn init_repo(dir: &Path) {
        GitRunner::run_checked(dir, &["init", "-b", "main"])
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
        std::fs::write(dir.join("README.md"), "# main\n").unwrap();
        GitRunner::run_checked(dir, &["add", "README.md"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["commit", "-m", "initial"])
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn deletes_merged_branch_and_restores_via_undo() {
        let temp = tempfile::tempdir().unwrap();
        init_repo(temp.path()).await;
        GitRunner::run_checked(temp.path(), &["branch", "feat/done"])
            .await
            .unwrap();

        let repo = RepoRecord {
            id: "r1".to_string(),
            name: "test".to_string(),
            path: crate::commands::normalize_path(temp.path()).unwrap(),
            base_branch: "main".to_string(),
            created_at: String::new(),
            updated_at: String::new(),
        };

        let res = delete_branches_impl(
            &repo,
            30,
            vec![DeleteBranchRequest {
                name: "feat/done".to_string(),
                force: false,
                remove_worktree: false,
            }],
        )
        .await
        .unwrap();

        assert_eq!(res.outcomes.len(), 1);
        assert!(res.outcomes[0].deleted);
        let sha = res.outcomes[0].tip_sha.clone().unwrap();

        let restored = restore_branch_impl(&repo, "feat/done", &sha).await.unwrap();
        assert_eq!(restored.name, "feat/done");
        assert_eq!(restored.sha, sha);
    }

    #[tokio::test]
    async fn hard_blocks_dirty_worktree_even_with_force() {
        let temp = tempfile::tempdir().unwrap();
        init_repo(temp.path()).await;
        let wt_parent = tempfile::tempdir().unwrap();
        let wt_dirty = wt_parent.path().join("dirty");
        GitRunner::run_checked(
            temp.path(),
            &[
                "worktree",
                "add",
                "-b",
                "feat/dirty",
                &wt_dirty.to_string_lossy(),
            ],
        )
        .await
        .unwrap();
        std::fs::write(wt_dirty.join("wip.txt"), "dirty").unwrap();

        let repo = RepoRecord {
            id: "r1".to_string(),
            name: "test".to_string(),
            path: crate::commands::normalize_path(temp.path()).unwrap(),
            base_branch: "main".to_string(),
            created_at: String::new(),
            updated_at: String::new(),
        };

        let res = delete_branches_impl(
            &repo,
            30,
            vec![DeleteBranchRequest {
                name: "feat/dirty".to_string(),
                force: true,
                remove_worktree: true,
            }],
        )
        .await
        .unwrap();

        assert!(!res.outcomes[0].deleted);
        assert!(res.outcomes[0]
            .error
            .as_deref()
            .unwrap()
            .contains("uncommitted"));
    }

    #[tokio::test]
    async fn removes_clean_worktree_with_branch_and_requires_force_for_unmerged() {
        let temp = tempfile::tempdir().unwrap();
        init_repo(temp.path()).await;
        let wt_parent = tempfile::tempdir().unwrap();
        let wt_clean = wt_parent.path().join("clean");
        GitRunner::run_checked(
            temp.path(),
            &[
                "worktree",
                "add",
                "-b",
                "feat/clean",
                &wt_clean.to_string_lossy(),
            ],
        )
        .await
        .unwrap();

        // Unmerged branch on main
        GitRunner::run_checked(temp.path(), &["checkout", "-b", "feat/unmerged"])
            .await
            .unwrap();
        std::fs::write(temp.path().join("extra.txt"), "x").unwrap();
        GitRunner::run_checked(temp.path(), &["add", "extra.txt"])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["commit", "-m", "unmerged"])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["checkout", "main"])
            .await
            .unwrap();

        let repo = RepoRecord {
            id: "r1".to_string(),
            name: "test".to_string(),
            path: crate::commands::normalize_path(temp.path()).unwrap(),
            base_branch: "main".to_string(),
            created_at: String::new(),
            updated_at: String::new(),
        };

        let res = delete_branches_impl(
            &repo,
            30,
            vec![
                DeleteBranchRequest {
                    name: "feat/clean".to_string(),
                    force: false,
                    remove_worktree: true,
                },
                DeleteBranchRequest {
                    name: "feat/unmerged".to_string(),
                    force: false,
                    remove_worktree: false,
                },
            ],
        )
        .await
        .unwrap();

        assert!(res.outcomes[0].deleted);
        assert!(res.outcomes[0].removed_worktree.is_some());
        assert!(!res.outcomes[1].deleted);

        let forced = delete_branches_impl(
            &repo,
            30,
            vec![DeleteBranchRequest {
                name: "feat/unmerged".to_string(),
                force: true,
                remove_worktree: false,
            }],
        )
        .await
        .unwrap();
        assert!(forced.outcomes[0].deleted);
    }

    proptest! {
        #[test]
        fn guard_always_blocks_base_current_or_dirty(
            is_base in any::<bool>(),
            is_current in any::<bool>(),
            is_dirty in any::<bool>(),
            uncommitted in 0usize..5,
            remove_wt in any::<bool>(),
        ) {
            let mut b = sample_branch("feat/prop");
            b.is_base = is_base;
            b.is_current = is_current;
            b.worktree_dirty = is_dirty;
            b.uncommitted_count = uncommitted;
            if is_dirty || uncommitted > 0 {
                b.worktree_path = Some("/tmp/wt".to_string());
            }

            let res = check_deletion_guard(&b, remove_wt);
            if is_base || is_current || is_dirty || uncommitted > 0 {
                prop_assert!(res.is_err());
            } else {
                prop_assert!(res.is_ok());
            }
        }
    }
}
