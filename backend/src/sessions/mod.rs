pub mod claude;
pub mod gemini;
pub mod linking;

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

pub const LIVE_THRESHOLD_SECS: i64 = 60;

pub fn home_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("USERPROFILE").map(PathBuf::from)
    }
    #[cfg(not(windows))]
    {
        std::env::var_os("HOME").map(PathBuf::from)
    }
}

pub fn file_modified_timestamp(path: &std::path::Path) -> Option<i64> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?;
    let secs = modified.duration_since(UNIX_EPOCH).ok()?.as_secs();
    i64::try_from(secs).ok()
}

pub fn current_unix_timestamp() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|d| i64::try_from(d.as_secs()).ok())
        .unwrap_or(0)
}

pub fn is_timestamp_live(modified_timestamp: Option<i64>, now_timestamp: i64) -> bool {
    match modified_timestamp {
        Some(ts) => now_timestamp.saturating_sub(ts) <= LIVE_THRESHOLD_SECS,
        None => false,
    }
}

pub fn format_unix_rfc3339(ts: i64) -> Option<String> {
    chrono::DateTime::from_timestamp(ts, 0).map(|dt| dt.to_rfc3339())
}

pub fn truncate_preview_text(text: &str, max_chars: usize) -> String {
    let trimmed = text.trim();
    if trimmed.chars().count() <= max_chars {
        return trimmed.to_string();
    }
    let prefix: String = trimmed.chars().take(max_chars).collect();
    format!("{prefix}…")
}

pub fn normalize_for_match(path: &str) -> String {
    let cleaned = path.replace('\\', "/").trim_end_matches('/').to_string();
    if cfg!(windows) {
        cleaned.to_lowercase()
    } else {
        cleaned
    }
}
