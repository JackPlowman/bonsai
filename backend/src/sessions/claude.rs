use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::models::{AiSession, SessionPreview, SessionPreviewMessage, SessionProvider};
use crate::sessions::{
    current_unix_timestamp, file_modified_timestamp, format_unix_rfc3339, home_dir,
    is_timestamp_live, normalize_for_match, truncate_preview_text,
};

/// Resolve the Claude Code CLI config directory (respects `CLAUDE_CONFIG_DIR`).
pub fn claude_config_dir(override_dir: Option<&Path>) -> Option<PathBuf> {
    if let Some(dir) = override_dir {
        return Some(dir.to_path_buf());
    }
    if let Some(env_dir) = std::env::var_os("CLAUDE_CONFIG_DIR") {
        if !env_dir.is_empty() {
            return Some(PathBuf::from(env_dir));
        }
    }
    home_dir().map(|h| h.join(".claude"))
}

/// Encode a filesystem path using Claude Code's project folder convention.
pub fn encode_project_path(path: &str) -> String {
    path.chars()
        .map(|c| {
            if c == '/' || c == '\\' || c == ':' || c == ' ' {
                '-'
            } else {
                c
            }
        })
        .collect()
}

fn extract_message_text(value: &Value) -> Option<String> {
    if let Some(s) = value.as_str() {
        let t = s.trim();
        return if t.is_empty() {
            None
        } else {
            Some(t.to_string())
        };
    }

    if let Some(arr) = value.as_array() {
        let mut parts = Vec::new();
        for item in arr {
            if let Some(text) = item.get("text").and_then(Value::as_str) {
                let t = text.trim();
                if !t.is_empty() {
                    parts.push(t);
                }
            }
        }
        if !parts.is_empty() {
            return Some(parts.join("\n"));
        }
    }

    None
}

/// Parse a Claude Code `.jsonl` transcript into a preview (first prompt + last 3 messages)
/// plus the discovered `cwd` if present.
pub fn parse_claude_jsonl_preview(
    session_id: &str,
    content: &str,
) -> (SessionPreview, Option<String>) {
    let mut first_prompt: Option<String> = None;
    let mut messages: Vec<SessionPreviewMessage> = Vec::new();
    let mut cwd: Option<String> = None;

    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(val) = serde_json::from_str::<Value>(line) else {
            continue;
        };

        if cwd.is_none() {
            if let Some(c) = val.get("cwd").and_then(Value::as_str) {
                if !c.trim().is_empty() {
                    cwd = Some(c.trim().to_string());
                }
            }
        }

        let role = val.get("type").and_then(Value::as_str).or_else(|| {
            val.get("message")
                .and_then(|m| m.get("role"))
                .and_then(Value::as_str)
        });

        let Some(role_str) = role else {
            continue;
        };

        if role_str != "user" && role_str != "assistant" {
            continue;
        }

        let text = val
            .get("message")
            .and_then(|m| m.get("content"))
            .and_then(extract_message_text)
            .or_else(|| val.get("content").and_then(extract_message_text));

        if let Some(t) = text {
            let truncated = truncate_preview_text(&t, 280);
            if role_str == "user" && first_prompt.is_none() {
                first_prompt = Some(truncated.clone());
            }
            messages.push(SessionPreviewMessage {
                role: role_str.to_string(),
                text: truncated,
            });
        }
    }

    let start = messages.len().saturating_sub(3);
    let last_messages = messages[start..].to_vec();

    (
        SessionPreview {
            provider: SessionProvider::Claude,
            session_id: session_id.to_string(),
            first_prompt,
            last_messages,
        },
        cwd,
    )
}

/// Scan `<claude_dir>/projects/` for sessions matching `target_paths`
/// (repository root and/or worktree paths).
pub fn scan_claude_sessions(
    target_paths: &[String],
    config_dir_override: Option<&Path>,
) -> Vec<AiSession> {
    let Some(base) = claude_config_dir(config_dir_override) else {
        return Vec::new();
    };
    let projects_dir = base.join("projects");
    let Ok(project_entries) = std::fs::read_dir(&projects_dir) else {
        return Vec::new();
    };

    let normalized_targets: Vec<(String, String)> = target_paths
        .iter()
        .map(|p| (p.clone(), normalize_for_match(p)))
        .collect();
    let encoded_targets: Vec<String> = target_paths
        .iter()
        .map(|p| encode_project_path(p).to_lowercase())
        .collect();

    let now_ts = current_unix_timestamp();
    let mut sessions = Vec::new();

    for proj_entry in project_entries.flatten() {
        let proj_path = proj_entry.path();
        if !proj_path.is_dir() {
            continue;
        }
        let dir_name = proj_entry.file_name().to_string_lossy().to_lowercase();
        let dir_matches = encoded_targets.contains(&dir_name);

        let Ok(files) = std::fs::read_dir(&proj_path) else {
            continue;
        };
        for file_entry in files.flatten() {
            let file_path = file_entry.path();
            if file_path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let Some(stem) = file_path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let session_id = stem.to_string();
            let content = std::fs::read_to_string(&file_path).unwrap_or_default();
            let (preview, cwd) = parse_claude_jsonl_preview(&session_id, &content);

            let matched_project_path = cwd
                .as_deref()
                .and_then(|c| {
                    let norm_cwd = normalize_for_match(c);
                    normalized_targets
                        .iter()
                        .find(|(_, norm_t)| norm_cwd == *norm_t)
                        .map(|(orig, _)| orig.clone())
                })
                .or_else(|| {
                    if dir_matches {
                        normalized_targets.first().map(|(orig, _)| orig.clone())
                    } else {
                        None
                    }
                });

            let Some(project_path) = matched_project_path else {
                continue;
            };

            let modified_timestamp = file_modified_timestamp(&file_path);
            let is_live = is_timestamp_live(modified_timestamp, now_ts);
            let title = preview
                .first_prompt
                .as_deref()
                .map(|p| truncate_preview_text(p, 72))
                .unwrap_or_else(|| format!("Claude {session_id}"));

            sessions.push(AiSession {
                provider: SessionProvider::Claude,
                session_id,
                title,
                project_path: Some(project_path),
                transcript_path: Some(file_path.to_string_lossy().into_owned()),
                modified_at: modified_timestamp.and_then(format_unix_rfc3339),
                modified_timestamp,
                is_live,
                is_expired: false,
                matched_branch: None,
                linked_explicitly: false,
                first_prompt: preview.first_prompt,
            });
        }
    }

    sessions.sort_by_key(|a| std::cmp::Reverse(a.modified_timestamp));
    sessions
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_string_and_block_array_messages_and_skips_bad_lines() {
        let jsonl = r#"
not json at all
{"type":"user","cwd":"/repo/bonsai","message":{"role":"user","content":"First prompt here"}}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Working on it"}]}}
{"type":"user","message":{"role":"user","content":"Follow up question"}}
{"type":"assistant","message":{"role":"assistant","content":"Done and verified"}}
"#;
        let (preview, cwd) = parse_claude_jsonl_preview("abc-123", jsonl);
        assert_eq!(cwd.as_deref(), Some("/repo/bonsai"));
        assert_eq!(preview.first_prompt.as_deref(), Some("First prompt here"));
        assert_eq!(preview.last_messages.len(), 3);
        assert_eq!(preview.last_messages[2].text, "Done and verified");
    }

    #[test]
    fn scans_claude_dir_override_and_detects_live_session() {
        let tmp = tempfile::tempdir().unwrap();
        let proj = tmp.path().join("projects").join("-repo-bonsai");
        std::fs::create_dir_all(&proj).unwrap();
        let file = proj.join("sess-live-1.jsonl");
        std::fs::write(
            &file,
            r#"{"type":"user","cwd":"/repo/bonsai","message":{"role":"user","content":"Build GitTree"}}"#,
        )
        .unwrap();

        let found = scan_claude_sessions(&["/repo/bonsai".to_string()], Some(tmp.path()));
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].session_id, "sess-live-1");
        assert!(found[0].is_live);
        assert_eq!(found[0].first_prompt.as_deref(), Some("Build GitTree"));
    }
}
