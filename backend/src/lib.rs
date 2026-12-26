#![cfg_attr(not(test), deny(clippy::unwrap_used))]

pub mod commands;
pub mod db;
pub mod error;
pub mod git;
pub mod github;
pub mod models;
pub mod sessions;
pub mod terminal;
pub mod watcher;

use std::path::Path;
use std::sync::Arc;

use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let db_path = app_data_dir.join("bonsai.db");
            let database = db::Database::open(&db_path)
                .map_err(|err| Box::new(err) as Box<dyn std::error::Error>)?;
            let app_handle = app.handle().clone();
            let repo_watcher = watcher::RepoWatcher::with_callback(
                Arc::new(move |payload| {
                    let _ = app_handle.emit(watcher::REPO_UPDATED_EVENT, payload);
                }),
                watcher::DEFAULT_DEBOUNCE,
            )
            .map_err(|err| Box::new(err) as Box<dyn std::error::Error>)?;
            repo_watcher.watch_default_session_dirs();
            if let Ok(existing_repos) = tauri::async_runtime::block_on(database.list_repos()) {
                for repo in existing_repos {
                    let _ = repo_watcher.watch_repo(&repo.id, Path::new(&repo.path));
                }
            }
            app.manage(database);
            app.manage(repo_watcher);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::health_check,
            commands::repos::add_repo,
            commands::repos::remove_repo,
            commands::repos::list_repos,
            commands::repos::update_repo_base_branch,
            commands::repos::get_settings,
            commands::repos::update_settings,
            commands::git::scan_repo,
            commands::git::scan_all_repos,
            commands::git::fetch_repo,
            commands::git::delete_branches,
            commands::git::restore_branch,
            commands::git::get_git_tree,
            commands::git::get_pr_statuses,
            commands::sessions::discover_sessions,
            commands::sessions::get_session_preview,
            commands::sessions::link_session,
            commands::sessions::unlink_session,
            commands::sessions::resume_session_in_terminal,
        ])
        .run(tauri::generate_context!());

    if let Err(err) = result {
        eprintln!("Failed to run Bonsai: {err}");
    }
}

#[cfg(test)]
mod tests {
    use super::commands::{health_check, normalize_path};

    #[tokio::test]
    async fn health_check_returns_ok() {
        let status = health_check().await.unwrap();
        assert_eq!(status.status, "ok");
        assert_eq!(status.version, env!("CARGO_PKG_VERSION"));
        assert!(!status.platform.is_empty());
    }

    #[test]
    fn normalize_path_strips_verbatim_prefix() {
        let temp = tempfile::tempdir().unwrap();
        let normalized = normalize_path(temp.path()).unwrap();
        assert!(!normalized.starts_with(r"\\?\"));
    }
}
