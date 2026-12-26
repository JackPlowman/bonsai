use std::path::Path;

use tauri::State;

use crate::db::Database;
use crate::error::AppError;
use crate::git::worktree::list_worktrees_with_status;
use crate::models::{AiSession, BranchSessionLink, SessionPreview, SessionProvider};
use crate::sessions::linking::{discover_and_merge_sessions, load_session_preview};
use crate::terminal::{launch_terminal, validate_session_id};

#[tauri::command]
pub async fn discover_sessions(
    repo_id: String,
    db: State<'_, Database>,
) -> Result<Vec<AiSession>, AppError> {
    let repo = db.get_repo(repo_id.clone()).await?;
    let links = db.list_session_links_for_repo(repo_id).await?;
    let worktrees = list_worktrees_with_status(Path::new(&repo.path))
        .await
        .unwrap_or_default();

    let sessions = tokio::task::spawn_blocking(move || {
        discover_and_merge_sessions(&repo, &worktrees, &links, None, None)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Session discovery task failed: {err}")))?;

    Ok(sessions)
}

#[tauri::command]
pub async fn get_session_preview(
    provider: SessionProvider,
    session_id: String,
    transcript_path: String,
) -> Result<SessionPreview, AppError> {
    tokio::task::spawn_blocking(move || {
        load_session_preview(provider, &session_id, Path::new(&transcript_path))
    })
    .await
    .map_err(|err| AppError::Internal(format!("Session preview task failed: {err}")))?
}

#[tauri::command]
pub async fn link_session(
    repo_id: String,
    branch_name: String,
    provider: SessionProvider,
    session_id: String,
    transcript_path: Option<String>,
    worktree_path: Option<String>,
    db: State<'_, Database>,
) -> Result<BranchSessionLink, AppError> {
    if branch_name.trim().is_empty() || session_id.trim().is_empty() {
        return Err(AppError::Validation(
            "Branch name and session ID are required".to_string(),
        ));
    }
    db.upsert_session_link(
        repo_id,
        branch_name.trim().to_string(),
        provider,
        session_id.trim().to_string(),
        transcript_path,
        worktree_path,
    )
    .await
}

#[tauri::command]
pub async fn unlink_session(
    repo_id: String,
    branch_name: String,
    provider: SessionProvider,
    session_id: String,
    db: State<'_, Database>,
) -> Result<(), AppError> {
    db.delete_session_link(repo_id, branch_name, provider, session_id)
        .await
}

#[tauri::command]
pub async fn resume_session_in_terminal(
    provider: SessionProvider,
    session_id: String,
    cwd: String,
    terminal: Option<String>,
    db: State<'_, Database>,
) -> Result<(), AppError> {
    let _ = validate_session_id(&session_id)?;
    let selected_terminal = match terminal {
        Some(value) if !value.trim().is_empty() => value,
        _ => db.get_settings().await?.preferred_terminal,
    };

    tokio::task::spawn_blocking(move || {
        launch_terminal(&selected_terminal, &cwd, provider, &session_id)
    })
    .await
    .map_err(|err| AppError::Internal(format!("Terminal launcher task failed: {err}")))?
}
