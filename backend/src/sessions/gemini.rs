use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::models::{AiSession, SessionPreview, SessionPreviewMessage, SessionProvider};
use crate::sessions::{
    current_unix_timestamp, file_modified_timestamp, format_unix_rfc3339, home_dir,
    is_timestamp_live, normalize_for_match, truncate_preview_text,
};

/// Resolve the Gemini CLI config root (respects `GEMINI_CLI_HOME`).
pub fn gemini_home_dir(override_dir: Option<&Path>) -> Option<PathBuf> {
    if let Some(dir) = override_dir {
        return Some(dir.to_path_buf());
    }
    if let Some(env_dir) = std::env::var_os("GEMINI_CLI_HOME") {
        if !env_dir.is_empty() {
            return Some(PathBuf::from(env_dir));
        }
    }
    home_dir().map(|h| h.join(".gemini"))
}

fn extract_gemini_text(val: &Value) -> Option<String> {
    if let Some(s) = val.as_str() {
        let t = s.trim();
        return if t.is_empty() {
            None
        } else {
            Some(t.to_string())
        };
    }
    if let Some(arr) = val.as_array() {
        let mut parts = Vec::new();
        for item in arr {
            if let Some(text) = item.get("text").and_then(Value::as_str) {
                let t = text.trim();
                if !t.is_empty() {
                    parts.push(t);
                }
            } else if let Some(s) = item.as_str() {
                let t = s.trim();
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

fn record_message(
    obj: &Value,
    first_prompt: &mut Option<String>,
    messages: &mut Vec<SessionPreviewMessage>,
    project_path: &mut Option<String>,
) {
    if project_path.is_none() {
        for key in ["cwd", "projectPath", "project_path", "workingDirectory"] {
            if let Some(p) = obj.get(key).and_then(Value::as_str) {
                if !p.trim().is_empty() {
                    *project_path = Some(p.trim().to_string());
                    break;
                }
            }
        }
    }

    let role_raw = obj
        .get("type")
        .and_then(Value::as_str)
        .or_else(|| obj.get("role").and_then(Value::as_str));

    let role = match role_raw {
        Some("user") => "user",
        Some("gemini") | Some("assistant") | Some("model") => "assistant",
        _ => return,
    };

    let text = obj
        .get("content")
        .and_then(extract_gemini_text)
        .or_else(|| obj.get("text").and_then(extract_gemini_text))
        .or_else(|| obj.get("parts").and_then(extract_gemini_text));

    if let Some(t) = text {
        let truncated = truncate_preview_text(&t, 280);
        if role == "user" && first_prompt.is_none() {
            *first_prompt = Some(truncated.clone());
        }
        messages.push(SessionPreviewMessage {
            role: role.to_string(),
            text: truncated,
        });
    }
}

/// Parse a Gemini CLI transcript (`.jsonl` or legacy `.json`) into a preview
/// (first prompt + last 3 messages) and optional discovered project path.
pub fn parse_gemini_transcript_preview(
    session_id: &str,
    content: &str,
    is_legacy_json: bool,
) -> (SessionPreview, Option<String>) {
    let mut first_prompt: Option<String> = None;
    let mut messages: Vec<SessionPreviewMessage> = Vec::new();
    let mut project_path: Option<String> = None;

    if is_legacy_json {
        if let Ok(root) = serde_json::from_str::<Value>(content) {
            if let Some(arr) = root.get("messages").and_then(Value::as_array) {
                for msg in arr {
                    record_message(msg, &mut first_prompt, &mut messages, &mut project_path);
                }
            } else if let Some(arr) = root.as_array() {
                for msg in arr {
                    record_message(msg, &mut first_prompt, &mut messages, &mut project_path);
                }
            }
            if project_path.is_none() {
                for key in ["cwd", "projectPath", "project_path"] {
                    if let Some(p) = root.get(key).and_then(Value::as_str) {
                        if !p.trim().is_empty() {
                            project_path = Some(p.trim().to_string());
                            break;
                        }
                    }
                }
            }
        }
    } else {
        for raw_line in content.lines() {
            let line = raw_line.trim();
            if line.is_empty() {
                continue;
            }
            let Ok(obj) = serde_json::from_str::<Value>(line) else {
                continue;
            };
            record_message(&obj, &mut first_prompt, &mut messages, &mut project_path);
        }
    }

    let start = messages.len().saturating_sub(3);
    let last_messages = messages[start..].to_vec();

    (
        SessionPreview {
            provider: SessionProvider::Gemini,
            session_id: session_id.to_string(),
            first_prompt,
            last_messages,
        },
        project_path,
    )
}

fn extract_gemini_session_id(file_path: &Path) -> Option<String> {
    let stem = file_path.file_stem()?.to_str()?;
    Some(stem.strip_prefix("session-").unwrap_or(stem).to_string())
}

/// Scan `<gemini_home>/tmp/<project>/chats/session-*.{jsonl,json}` for sessions
/// matching `target_paths`.
pub fn scan_gemini_sessions(
    target_paths: &[String],
    home_override: Option<&Path>,
) -> Vec<AiSession> {
    let Some(base) = gemini_home_dir(home_override) else {
        return Vec::new();
    };
    let tmp_dir = base.join("tmp");
    let Ok(project_entries) = std::fs::read_dir(&tmp_dir) else {
        return Vec::new();
    };

    let normalized_targets: Vec<(String, String)> = target_paths
        .iter()
        .map(|p| (p.clone(), normalize_for_match(p)))
        .collect();
    let project_names: Vec<String> = target_paths
        .iter()
        .filter_map(|p| {
            Path::new(p)
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
        })
        .collect();

    let now_ts = current_unix_timestamp();
    let mut sessions = Vec::new();

    for proj_entry in project_entries.flatten() {
        let proj_path = proj_entry.path();
        let chats_dir = proj_path.join("chats");
        if !chats_dir.is_dir() {
            continue;
        }
        let dir_name = proj_entry.file_name().to_string_lossy().to_lowercase();
        let dir_name_matches = project_names.contains(&dir_name);

        let Ok(files) = std::fs::read_dir(&chats_dir) else {
            continue;
        };
        for file_entry in files.flatten() {
            let file_path = file_entry.path();
            let ext = file_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or_default();
            let is_legacy_json = match ext {
                "jsonl" => false,
                "json" => true,
                _ => continue,
            };

            let Some(session_id) = extract_gemini_session_id(&file_path) else {
                continue;
            };
            let content = std::fs::read_to_string(&file_path).unwrap_or_default();
            let (preview, discovered_path) =
                parse_gemini_transcript_preview(&session_id, &content, is_legacy_json);

            let matched_project_path = discovered_path
                .as_deref()
                .and_then(|p| {
                    let norm_p = normalize_for_match(p);
                    normalized_targets
                        .iter()
                        .find(|(_, norm_t)| norm_p == *norm_t)
                        .map(|(orig, _)| orig.clone())
                })
                .or_else(|| {
                    if dir_name_matches {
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
                .unwrap_or_else(|| format!("Gemini {session_id}"));

            sessions.push(AiSession {
                provider: SessionProvider::Gemini,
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
    fn parses_jsonl_and_legacy_json_gemini_transcripts() {
        let jsonl = r#"
{"type":"user","cwd":"/repo/bonsai","content":"Refactor GitTree"}
{"type":"gemini","content":[{"text":"Sure, updating lane colors"}]}
{"type":"user","content":"Add property test"}
{"type":"model","content":"Added fast-check test"}
"#;
        let (p1, cwd1) = parse_gemini_transcript_preview("gem-1", jsonl, false);
        assert_eq!(cwd1.as_deref(), Some("/repo/bonsai"));
        assert_eq!(p1.first_prompt.as_deref(), Some("Refactor GitTree"));
        assert_eq!(p1.last_messages.len(), 3);
        assert_eq!(p1.last_messages[2].text, "Added fast-check test");

        let legacy = r#"{
            "projectPath": "/repo/bonsai",
            "messages": [
                {"type": "user", "content": "Legacy prompt"},
                {"type": "gemini", "content": "Legacy reply"}
            ]
        }"#;
        let (p2, cwd2) = parse_gemini_transcript_preview("gem-2", legacy, true);
        assert_eq!(cwd2.as_deref(), Some("/repo/bonsai"));
        assert_eq!(p2.first_prompt.as_deref(), Some("Legacy prompt"));
        assert_eq!(p2.last_messages.len(), 2);
    }

    #[test]
    fn scans_gemini_home_override_for_jsonl_and_json() {
        let tmp = tempfile::tempdir().unwrap();
        let chats = tmp.path().join("tmp").join("bonsai").join("chats");
        std::fs::create_dir_all(&chats).unwrap();
        std::fs::write(
            chats.join("session-uuid-1.jsonl"),
            r#"{"type":"user","cwd":"/work/bonsai","content":"Check worktrees"}"#,
        )
        .unwrap();
        std::fs::write(
            chats.join("session-uuid-2.json"),
            r#"{"messages":[{"type":"user","content":"Old session"}]}"#,
        )
        .unwrap();

        let found = scan_gemini_sessions(&["/work/bonsai".to_string()], Some(tmp.path()));
        assert_eq!(found.len(), 2);
        assert!(found.iter().all(|s| s.is_live));
        assert!(found.iter().any(|s| s.session_id == "uuid-1"));
        assert!(found.iter().any(|s| s.session_id == "uuid-2"));
    }
}
