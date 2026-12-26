pub mod git;
pub mod repos;
pub mod sessions;

use std::path::Path;

use crate::error::AppError;
use crate::models::HealthStatus;

/// Normalize a filesystem path using `dunce::canonicalize` so Windows `\\?\`
/// verbatim prefixes never leak into UI display, Git commands, or SQLite.
pub fn normalize_path(path: &Path) -> Result<String, AppError> {
    let canonical = dunce::canonicalize(path)
        .map_err(|err| AppError::Io(format!("Failed to normalize '{}': {err}", path.display())))?;
    Ok(canonical.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn health_check() -> Result<HealthStatus, AppError> {
    Ok(HealthStatus {
        status: "ok".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
    })
}
