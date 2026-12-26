use std::collections::HashMap;
use std::path::Path;

use crate::error::AppError;
use crate::models::{
    AiSession, BranchSessionLink, RepoRecord, SessionPreview, SessionProvider, WorktreeInfo,
};
use crate::sessions::claude::{parse_claude_jsonl_preview, scan_claude_sessions};
use crate::sessions::gemini::{parse_gemini_transcript_preview, scan_gemini_sessions};
use crate::sessions::normalize_for_match;

/// Discover Claude Code and Gemini CLI sessions across a repository root and all
/// linked worktrees, auto-matching sessions from a branch's dedicated worktree
/// path and merging explicit SQLite links with 30-day transcript expiry checks.
pub fn discover_and_merge_sessions(
    repo: &RepoRecord,
    worktrees: &[WorktreeInfo],
    explicit_links: &[BranchSessionLink],
    claude_dir_override: Option<&Path>,
    gemini_home_override: Option<&Path>,
) -> Vec<AiSession> {
    let mut target_paths = vec![repo.path.clone()];
    let mut branch_by_norm_path: HashMap<String, String> = HashMap::new();

    for wt in worktrees {
        let norm_wt = normalize_for_match(&wt.path);
        let norm_repo = normalize_for_match(&repo.path);
        if norm_wt != norm_repo
            && !target_paths
                .iter()
                .any(|p| normalize_for_match(p) == norm_wt)
        {
            target_paths.push(wt.path.clone());
        }
        if let Some(branch) = &wt.branch {
            // Only auto-match dedicated (non-main-repo) worktree paths to avoid
            // assigning every repo-root session to whichever branch is checked out.
            if norm_wt != norm_repo {
                branch_by_norm_path.insert(norm_wt, branch.clone());
            }
        }
    }

    let mut discovered = scan_claude_sessions(&target_paths, claude_dir_override);
    discovered.extend(scan_gemini_sessions(&target_paths, gemini_home_override));

    // Apply worktree auto-matching
    for session in &mut discovered {
        if let Some(proj) = &session.project_path {
            let norm = normalize_for_match(proj);
            if let Some(branch) = branch_by_norm_path.get(&norm) {
                session.matched_branch = Some(branch.clone());
            }
        }
    }

    // Index discovered sessions by (provider, session_id)
    let mut index_by_key: HashMap<(SessionProvider, String), usize> = HashMap::new();
    for (idx, s) in discovered.iter().enumerate() {
        index_by_key.insert((s.provider, s.session_id.clone()), idx);
    }

    // Merge explicit SQLite links and verify transcript existence (30-day expiry guard)
    for link in explicit_links {
        let key = (link.provider, link.session_id.clone());
        if let Some(&idx) = index_by_key.get(&key) {
            let s = &mut discovered[idx];
            s.matched_branch = Some(link.branch_name.clone());
            s.linked_explicitly = true;
            if let Some(tp) = &s.transcript_path {
                s.is_expired = !Path::new(tp).exists();
            }
        } else {
            let transcript_exists = link
                .transcript_path
                .as_deref()
                .is_some_and(|p| Path::new(p).exists());
            let title = match link.provider {
                SessionProvider::Claude => format!("Claude {}", link.session_id),
                SessionProvider::Gemini => format!("Gemini {}", link.session_id),
            };
            let idx = discovered.len();
            discovered.push(AiSession {
                provider: link.provider,
                session_id: link.session_id.clone(),
                title,
                project_path: link.worktree_path.clone(),
                transcript_path: link.transcript_path.clone(),
                modified_at: None,
                modified_timestamp: None,
                is_live: false,
                is_expired: !transcript_exists,
                matched_branch: Some(link.branch_name.clone()),
                linked_explicitly: true,
                first_prompt: None,
            });
            index_by_key.insert(key, idx);
        }
    }

    discovered.sort_by(|a, b| {
        b.is_live
            .cmp(&a.is_live)
            .then_with(|| b.linked_explicitly.cmp(&a.linked_explicitly))
            .then_with(|| b.modified_timestamp.cmp(&a.modified_timestamp))
    });

    discovered
}

/// Load a session preview from a transcript file on disk.
pub fn load_session_preview(
    provider: SessionProvider,
    session_id: &str,
    transcript_path: &Path,
) -> Result<SessionPreview, AppError> {
    if !transcript_path.exists() {
        return Err(AppError::NotFound(format!(
            "Session transcript not found (may have expired): '{}'",
            transcript_path.display()
        )));
    }
    let content = std::fs::read_to_string(transcript_path).map_err(|err| {
        AppError::Io(format!(
            "Failed to read transcript '{}': {err}",
            transcript_path.display()
        ))
    })?;

    let preview = match provider {
        SessionProvider::Claude => parse_claude_jsonl_preview(session_id, &content).0,
        SessionProvider::Gemini => {
            let is_legacy = transcript_path.extension().and_then(|e| e.to_str()) == Some("json");
            parse_gemini_transcript_preview(session_id, &content, is_legacy).0
        }
    };

    Ok(preview)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auto_matches_worktree_sessions_and_marks_missing_linked_transcript_expired() {
        let claude_tmp = tempfile::tempdir().unwrap();
        let wt_path = "/repos/bonsai-wt-feat".to_string();
        let proj = claude_tmp
            .path()
            .join("projects")
            .join("-repos-bonsai-wt-feat");
        std::fs::create_dir_all(&proj).unwrap();
        std::fs::write(
            proj.join("wt-sess-1.jsonl"),
            r#"{"type":"user","cwd":"/repos/bonsai-wt-feat","message":{"role":"user","content":"Implement feature"}}"#,
        )
        .unwrap();

        let repo = RepoRecord {
            id: "r1".to_string(),
            name: "bonsai".to_string(),
            path: "/repos/bonsai".to_string(),
            base_branch: "main".to_string(),
            created_at: String::new(),
            updated_at: String::new(),
        };

        let worktrees = vec![
            WorktreeInfo {
                path: "/repos/bonsai".to_string(),
                branch: Some("main".to_string()),
                head_sha: None,
                is_bare: false,
                is_detached: false,
                is_dirty: false,
                uncommitted_count: 0,
            },
            WorktreeInfo {
                path: wt_path.clone(),
                branch: Some("feat/ui".to_string()),
                head_sha: None,
                is_bare: false,
                is_detached: false,
                is_dirty: false,
                uncommitted_count: 0,
            },
        ];

        let explicit = vec![BranchSessionLink {
            id: "l1".to_string(),
            repo_id: "r1".to_string(),
            branch_name: "feat/old".to_string(),
            provider: SessionProvider::Gemini,
            session_id: "pruned-uuid".to_string(),
            transcript_path: Some("/nonexistent/session-pruned-uuid.jsonl".to_string()),
            worktree_path: None,
            created_at: String::new(),
        }];

        let gemini_tmp = tempfile::tempdir().unwrap();
        let sessions = discover_and_merge_sessions(
            &repo,
            &worktrees,
            &explicit,
            Some(claude_tmp.path()),
            Some(gemini_tmp.path()),
        );

        let wt_sess = sessions
            .iter()
            .find(|s| s.session_id == "wt-sess-1")
            .unwrap();
        assert_eq!(wt_sess.matched_branch.as_deref(), Some("feat/ui"));
        assert!(!wt_sess.is_expired);

        let expired_sess = sessions
            .iter()
            .find(|s| s.session_id == "pruned-uuid")
            .unwrap();
        assert!(expired_sess.is_expired);
        assert!(expired_sess.linked_explicitly);
        assert_eq!(expired_sess.matched_branch.as_deref(), Some("feat/old"));
    }
}
