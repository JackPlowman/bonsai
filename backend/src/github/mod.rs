use std::path::Path;

use serde::Deserialize;
use tokio::process::Command;

use crate::error::AppError;
use crate::models::{PrStatus, PrStatusResponse};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawGhPr {
    head_ref_name: String,
    number: u64,
    state: String,
    url: String,
    #[serde(default)]
    review_decision: Option<String>,
    #[serde(default)]
    is_draft: bool,
}

/// Parse JSON output from `gh pr list --json headRefName,number,state,url,reviewDecision,isDraft`.
pub fn parse_gh_pr_list(json: &str) -> Result<Vec<PrStatus>, AppError> {
    let raw: Vec<RawGhPr> = serde_json::from_str(json)
        .map_err(|err| AppError::Internal(format!("Failed to parse gh pr list JSON: {err}")))?;

    Ok(raw
        .into_iter()
        .map(|pr| {
            let review_decision = pr.review_decision.filter(|s| !s.trim().is_empty());
            PrStatus {
                branch_name: pr.head_ref_name,
                number: pr.number,
                state: pr.state,
                url: pr.url,
                review_decision,
                is_draft: pr.is_draft,
            }
        })
        .collect())
}

/// Fetch pull request statuses via optional `gh` CLI.
///
/// Gracefully returns `available: false` (never an error) when `gh` PR badges
/// are disabled, `gh` is not installed, unauthenticated, or the repository is
/// not hosted on GitHub.
pub async fn fetch_pr_statuses(repo_root: &Path, enabled: bool) -> PrStatusResponse {
    if !enabled {
        return PrStatusResponse {
            available: false,
            reason: Some("PR status badges disabled in settings".to_string()),
            pull_requests: Vec::new(),
        };
    }

    let mut cmd = Command::new("gh");
    cmd.current_dir(repo_root).args([
        "pr",
        "list",
        "--state",
        "all",
        "--limit",
        "100",
        "--json",
        "headRefName,number,state,url,reviewDecision,isDraft",
    ]);

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = match cmd.output().await {
        Ok(out) => out,
        Err(err) => {
            return PrStatusResponse {
                available: false,
                reason: Some(format!("gh CLI unavailable: {err}")),
                pull_requests: Vec::new(),
            };
        }
    };

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return PrStatusResponse {
            available: false,
            reason: Some(if stderr.is_empty() {
                "gh CLI returned non-zero status".to_string()
            } else {
                stderr
            }),
            pull_requests: Vec::new(),
        };
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    match parse_gh_pr_list(&stdout) {
        Ok(pull_requests) => PrStatusResponse {
            available: true,
            reason: None,
            pull_requests,
        },
        Err(err) => PrStatusResponse {
            available: false,
            reason: Some(err.to_string()),
            pull_requests: Vec::new(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_gh_pr_json_payload() {
        let sample = r#"[
            {
                "headRefName": "feat/tree",
                "number": 142,
                "state": "MERGED",
                "url": "https://github.com/example/repo/pull/142",
                "reviewDecision": "APPROVED",
                "isDraft": false
            },
            {
                "headRefName": "feat/draft",
                "number": 145,
                "state": "OPEN",
                "url": "https://github.com/example/repo/pull/145",
                "reviewDecision": "",
                "isDraft": true
            }
        ]"#;
        let prs = parse_gh_pr_list(sample).unwrap();
        assert_eq!(prs.len(), 2);
        assert_eq!(prs[0].number, 142);
        assert_eq!(prs[0].review_decision.as_deref(), Some("APPROVED"));
        assert!(!prs[0].is_draft);
        assert_eq!(prs[1].number, 145);
        assert_eq!(prs[1].review_decision, None);
        assert!(prs[1].is_draft);
    }

    #[tokio::test]
    async fn disabled_pr_badges_returns_graceful_noop() {
        let temp = tempfile::tempdir().unwrap();
        let res = fetch_pr_statuses(temp.path(), false).await;
        assert!(!res.available);
        assert!(res.pull_requests.is_empty());
        assert!(res.reason.is_some());
    }

    #[tokio::test]
    async fn non_github_repo_returns_graceful_fallback() {
        let temp = tempfile::tempdir().unwrap();
        let res = fetch_pr_statuses(temp.path(), true).await;
        assert!(!res.available);
        assert!(res.pull_requests.is_empty());
    }
}
