use rusqlite::Connection;

use crate::error::AppError;
use crate::models::UserSettings;

const MIGRATION_001_SQL: &str = "
CREATE TABLE IF NOT EXISTS repositories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    path TEXT NOT NULL UNIQUE,
    base_branch TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    stale_threshold_days INTEGER NOT NULL,
    preferred_terminal TEXT NOT NULL,
    show_pr_badges INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS branch_session_links (
    id TEXT PRIMARY KEY,
    repo_id TEXT NOT NULL,
    branch_name TEXT NOT NULL,
    provider TEXT NOT NULL CHECK (provider IN ('claude', 'gemini')),
    session_id TEXT NOT NULL,
    transcript_path TEXT,
    worktree_path TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(repo_id, branch_name, provider, session_id),
    FOREIGN KEY(repo_id) REFERENCES repositories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_branch_session_links_repo_branch
    ON branch_session_links(repo_id, branch_name);
";

pub fn run_migrations(conn: &Connection) -> Result<(), AppError> {
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);",
    )
    .map_err(|err| AppError::Database(format!("Failed to initialize migrations table: {err}")))?;

    let applied: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM schema_migrations WHERE version = 1",
            [],
            |row| row.get(0),
        )
        .map_err(|err| AppError::Database(format!("Failed to query schema_migrations: {err}")))?;

    if applied == 0 {
        conn.execute_batch(MIGRATION_001_SQL)
            .map_err(|err| AppError::Database(format!("Migration 1 failed: {err}")))?;

        let defaults = UserSettings::default();
        conn.execute(
            "INSERT OR IGNORE INTO settings (id, stale_threshold_days, preferred_terminal, show_pr_badges)
VALUES (1, ?1, ?2, ?3)",
            rusqlite::params![
                defaults.stale_threshold_days,
                defaults.preferred_terminal,
                i32::from(defaults.show_pr_badges),
            ],
        )
        .map_err(|err| AppError::Database(format!("Failed to seed default settings: {err}")))?;

        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            rusqlite::params![now],
        )
        .map_err(|err| AppError::Database(format!("Failed to record migration 1: {err}")))?;
    }

    Ok(())
}
