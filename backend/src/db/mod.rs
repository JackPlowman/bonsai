pub mod migrations;

use std::path::Path;
use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{BranchSessionLink, RepoRecord, SessionProvider, UserSettings};

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|err| {
                AppError::Io(format!(
                    "Failed to create database directory '{}': {err}",
                    parent.display()
                ))
            })?;
        }
        let conn = Connection::open(path)
            .map_err(|err| AppError::Database(format!("Failed to open SQLite database: {err}")))?;
        migrations::run_migrations(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()
            .map_err(|err| AppError::Database(format!("Failed to open in-memory DB: {err}")))?;
        migrations::run_migrations(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    async fn with_conn<T, F>(&self, op: F) -> Result<T, AppError>
    where
        T: Send + 'static,
        F: FnOnce(&Connection) -> Result<T, AppError> + Send + 'static,
    {
        let conn_arc = Arc::clone(&self.conn);
        tokio::task::spawn_blocking(move || {
            let guard = conn_arc
                .lock()
                .map_err(|err| AppError::Database(format!("Database mutex poisoned: {err}")))?;
            op(&guard)
        })
        .await
        .map_err(|err| AppError::Internal(format!("Blocking database task failed: {err}")))?
    }

    pub async fn insert_repo(
        &self,
        name: String,
        path: String,
        base_branch: String,
    ) -> Result<RepoRecord, AppError> {
        let id = Uuid::new_v4().to_string();
        let now = chrono::Utc::now().to_rfc3339();
        let record = RepoRecord {
            id,
            name,
            path,
            base_branch,
            created_at: now.clone(),
            updated_at: now,
        };
        let to_insert = record.clone();

        self.with_conn(move |conn| {
            conn.execute(
                "INSERT INTO repositories (id, name, path, base_branch, created_at, updated_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    to_insert.id,
                    to_insert.name,
                    to_insert.path,
                    to_insert.base_branch,
                    to_insert.created_at,
                    to_insert.updated_at,
                ],
            )
            .map_err(|err| match err {
                rusqlite::Error::SqliteFailure(sqlite_err, _)
                    if sqlite_err.code == rusqlite::ErrorCode::ConstraintViolation =>
                {
                    AppError::Validation(format!(
                        "Repository '{}' is already tracked",
                        to_insert.path
                    ))
                }
                other => AppError::Database(format!("Failed to insert repository: {other}")),
            })?;
            Ok(to_insert)
        })
        .await
    }

    pub async fn delete_repo(&self, repo_id: String) -> Result<(), AppError> {
        self.with_conn(move |conn| {
            let affected = conn
                .execute("DELETE FROM repositories WHERE id = ?1", params![repo_id])
                .map_err(|err| AppError::Database(format!("Failed to delete repository: {err}")))?;
            if affected == 0 {
                return Err(AppError::NotFound(format!(
                    "Repository '{repo_id}' not found"
                )));
            }
            Ok(())
        })
        .await
    }

    pub async fn list_repos(&self) -> Result<Vec<RepoRecord>, AppError> {
        self.with_conn(|conn| {
            let mut stmt = conn
                .prepare(
                    "SELECT id, name, path, base_branch, created_at, updated_at
FROM repositories
ORDER BY name COLLATE NOCASE ASC",
                )
                .map_err(|err| {
                    AppError::Database(format!("Failed to prepare list_repos: {err}"))
                })?;
            let rows = stmt.query_map([], map_repo_row).map_err(|err| {
                AppError::Database(format!("Failed to query repositories: {err}"))
            })?;
            let mut repos = Vec::new();
            for row in rows {
                repos.push(row.map_err(|err| {
                    AppError::Database(format!("Failed to read repo row: {err}"))
                })?);
            }
            Ok(repos)
        })
        .await
    }

    pub async fn get_repo(&self, repo_id: String) -> Result<RepoRecord, AppError> {
        self.with_conn(move |conn| {
            conn.query_row(
                "SELECT id, name, path, base_branch, created_at, updated_at
FROM repositories
WHERE id = ?1",
                params![repo_id],
                map_repo_row,
            )
            .optional()
            .map_err(|err| AppError::Database(format!("Failed to query repository: {err}")))?
            .ok_or_else(|| AppError::NotFound(format!("Repository '{repo_id}' not found")))
        })
        .await
    }

    pub async fn update_repo_base_branch(
        &self,
        repo_id: String,
        base_branch: String,
    ) -> Result<RepoRecord, AppError> {
        let now = chrono::Utc::now().to_rfc3339();
        self.with_conn(move |conn| {
            let affected = conn
                .execute(
                    "UPDATE repositories SET base_branch = ?1, updated_at = ?2 WHERE id = ?3",
                    params![base_branch, now, repo_id],
                )
                .map_err(|err| {
                    AppError::Database(format!("Failed to update repository base branch: {err}"))
                })?;
            if affected == 0 {
                return Err(AppError::NotFound(format!(
                    "Repository '{repo_id}' not found"
                )));
            }
            conn.query_row(
                "SELECT id, name, path, base_branch, created_at, updated_at
FROM repositories
WHERE id = ?1",
                params![repo_id],
                map_repo_row,
            )
            .map_err(|err| AppError::Database(format!("Failed to reload repository: {err}")))
        })
        .await
    }

    pub async fn get_settings(&self) -> Result<UserSettings, AppError> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT stale_threshold_days, preferred_terminal, show_pr_badges
FROM settings
WHERE id = 1",
                [],
                |row| {
                    let show_pr: i32 = row.get(2)?;
                    Ok(UserSettings {
                        stale_threshold_days: row.get(0)?,
                        preferred_terminal: row.get(1)?,
                        show_pr_badges: show_pr != 0,
                    })
                },
            )
            .map_err(|err| AppError::Database(format!("Failed to read settings: {err}")))
        })
        .await
    }

    pub async fn update_settings(&self, settings: UserSettings) -> Result<UserSettings, AppError> {
        let updated = settings.clone();
        self.with_conn(move |conn| {
            conn.execute(
                "UPDATE settings
SET stale_threshold_days = ?1, preferred_terminal = ?2, show_pr_badges = ?3
WHERE id = 1",
                params![
                    updated.stale_threshold_days,
                    updated.preferred_terminal,
                    i32::from(updated.show_pr_badges),
                ],
            )
            .map_err(|err| AppError::Database(format!("Failed to update settings: {err}")))?;
            Ok(updated)
        })
        .await
    }

    pub async fn upsert_session_link(
        &self,
        repo_id: String,
        branch_name: String,
        provider: SessionProvider,
        session_id: String,
        transcript_path: Option<String>,
        worktree_path: Option<String>,
    ) -> Result<BranchSessionLink, AppError> {
        let id = Uuid::new_v4().to_string();
        let created_at = chrono::Utc::now().to_rfc3339();
        let link = BranchSessionLink {
            id,
            repo_id,
            branch_name,
            provider,
            session_id,
            transcript_path,
            worktree_path,
            created_at,
        };
        let to_save = link.clone();

        self.with_conn(move |conn| {
            conn.execute(
                "INSERT INTO branch_session_links
    (id, repo_id, branch_name, provider, session_id, transcript_path, worktree_path, created_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
ON CONFLICT(repo_id, branch_name, provider, session_id) DO UPDATE SET
    transcript_path = excluded.transcript_path,
    worktree_path = excluded.worktree_path",
                params![
                    to_save.id,
                    to_save.repo_id,
                    to_save.branch_name,
                    to_save.provider.as_str(),
                    to_save.session_id,
                    to_save.transcript_path,
                    to_save.worktree_path,
                    to_save.created_at,
                ],
            )
            .map_err(|err| AppError::Database(format!("Failed to upsert session link: {err}")))?;

            conn.query_row(
                "SELECT id, repo_id, branch_name, provider, session_id, transcript_path, worktree_path, created_at
FROM branch_session_links
WHERE repo_id = ?1 AND branch_name = ?2 AND provider = ?3 AND session_id = ?4",
                params![
                    to_save.repo_id,
                    to_save.branch_name,
                    to_save.provider.as_str(),
                    to_save.session_id,
                ],
                map_session_link_row,
            )
            .map_err(|err| AppError::Database(format!("Failed to reload session link: {err}")))
        })
        .await
    }

    pub async fn delete_session_link(
        &self,
        repo_id: String,
        branch_name: String,
        provider: SessionProvider,
        session_id: String,
    ) -> Result<(), AppError> {
        self.with_conn(move |conn| {
            conn.execute(
                "DELETE FROM branch_session_links
WHERE repo_id = ?1 AND branch_name = ?2 AND provider = ?3 AND session_id = ?4",
                params![repo_id, branch_name, provider.as_str(), session_id],
            )
            .map_err(|err| AppError::Database(format!("Failed to delete session link: {err}")))?;
            Ok(())
        })
        .await
    }

    pub async fn list_session_links_for_repo(
        &self,
        repo_id: String,
    ) -> Result<Vec<BranchSessionLink>, AppError> {
        self.with_conn(move |conn| {
            let mut stmt = conn
                .prepare(
                    "SELECT id, repo_id, branch_name, provider, session_id, transcript_path, worktree_path, created_at
FROM branch_session_links
WHERE repo_id = ?1
ORDER BY created_at DESC",
                )
                .map_err(|err| {
                    AppError::Database(format!("Failed to prepare session links query: {err}"))
                })?;
            let rows = stmt
                .query_map(params![repo_id], map_session_link_row)
                .map_err(|err| AppError::Database(format!("Failed to query session links: {err}")))?;
            let mut links = Vec::new();
            for row in rows {
                links.push(row.map_err(|err| {
                    AppError::Database(format!("Failed to read session link row: {err}"))
                })?);
            }
            Ok(links)
        })
        .await
    }
}

fn map_repo_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<RepoRecord> {
    Ok(RepoRecord {
        id: row.get(0)?,
        name: row.get(1)?,
        path: row.get(2)?,
        base_branch: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn map_session_link_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<BranchSessionLink> {
    let provider_str: String = row.get(3)?;
    let provider = SessionProvider::parse(&provider_str).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(
            3,
            rusqlite::types::Type::Text,
            format!("Invalid session provider '{provider_str}'").into(),
        )
    })?;
    Ok(BranchSessionLink {
        id: row.get(0)?,
        repo_id: row.get(1)?,
        branch_name: row.get(2)?,
        provider,
        session_id: row.get(4)?,
        transcript_path: row.get(5)?,
        worktree_path: row.get(6)?,
        created_at: row.get(7)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn migrations_are_idempotent() {
        let db = Database::open_in_memory().unwrap();
        db.with_conn(|conn| {
            migrations::run_migrations(conn)?;
            migrations::run_migrations(conn)?;
            Ok(())
        })
        .await
        .unwrap();

        let settings = db.get_settings().await.unwrap();
        assert_eq!(settings.stale_threshold_days, 30);
        assert!(!settings.show_pr_badges);
    }

    #[tokio::test]
    async fn repo_crud_and_duplicate_guard() {
        let db = Database::open_in_memory().unwrap();
        let repo = db
            .insert_repo(
                "bonsai".to_string(),
                "/tmp/bonsai".to_string(),
                "main".to_string(),
            )
            .await
            .unwrap();

        let list = db.list_repos().await.unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, repo.id);

        let dup = db
            .insert_repo(
                "bonsai2".to_string(),
                "/tmp/bonsai".to_string(),
                "main".to_string(),
            )
            .await;
        assert!(matches!(dup, Err(AppError::Validation(_))));

        let updated = db
            .update_repo_base_branch(repo.id.clone(), "develop".to_string())
            .await
            .unwrap();
        assert_eq!(updated.base_branch, "develop");

        db.delete_repo(repo.id).await.unwrap();
        assert!(db.list_repos().await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn session_links_cascade_on_repo_delete() {
        let db = Database::open_in_memory().unwrap();
        let repo = db
            .insert_repo(
                "demo".to_string(),
                "/tmp/demo".to_string(),
                "main".to_string(),
            )
            .await
            .unwrap();

        let link = db
            .upsert_session_link(
                repo.id.clone(),
                "feat/a".to_string(),
                SessionProvider::Claude,
                "sess-123".to_string(),
                Some("/tmp/sess-123.jsonl".to_string()),
                None,
            )
            .await
            .unwrap();
        assert_eq!(link.provider, SessionProvider::Claude);

        let links = db
            .list_session_links_for_repo(repo.id.clone())
            .await
            .unwrap();
        assert_eq!(links.len(), 1);

        db.delete_repo(repo.id.clone()).await.unwrap();
        let after = db.list_session_links_for_repo(repo.id).await.unwrap();
        assert!(after.is_empty());
    }

    #[tokio::test]
    async fn settings_update_persists() {
        let db = Database::open_in_memory().unwrap();
        let new_settings = UserSettings {
            stale_threshold_days: 14,
            preferred_terminal: "iTerm2".to_string(),
            show_pr_badges: true,
        };
        db.update_settings(new_settings.clone()).await.unwrap();
        let loaded = db.get_settings().await.unwrap();
        assert_eq!(loaded, new_settings);
    }
}
