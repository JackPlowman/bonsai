#![cfg_attr(not(test), deny(clippy::unwrap_used))]

pub mod commands;
pub mod error;
pub mod models;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![commands::health_check])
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
