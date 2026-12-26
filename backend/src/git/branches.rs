use std::collections::{HashMap, HashSet};
use std::path::Path;

use crate::error::AppError;
use crate::git::worktree::list_worktrees_with_status;
use crate::git::GitRunner;
use crate::models::{BranchInfo, BranchStatus, RepoRecord, RepoScanResult, WorktreeInfo};

const FOR_EACH_REF_FORMAT: &str =
    "%(refname:short)%1f%(HEAD)%1f%(upstream:short)%1f%(upstream:track)%1f%(objectname)%1f%(committerdate:relative)%1f%(committerdate:unix)%1f%(contents:subject)";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedRef {
    pub name: String,
    pub is_current: bool,
    pub upstream: Option<String>,
    pub upstream_gone: bool,
    pub ahead: u32,
    pub behind: u32,
    pub last_commit_sha: String,
    pub last_commit_date: String,
    pub last_commit_timestamp: i64,
    pub last_commit_subject: String,
}

/// Parse `%(upstream:track)` such as `"[ahead 2, behind 1]"`, `"[ahead 3]"`, `"[gone]"`.
pub fn parse_ahead_behind(track: &str) -> (u32, u32, bool) {
    let trimmed = track.trim();
    if trimmed.is_empty() {
        return (0, 0, false);
    }

    let inner = trimmed
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(trimmed);

    let mut ahead = 0u32;
    let mut behind = 0u32;
    let mut gone = false;

    for part in inner.split(',') {
        let token = part.trim();
        if token == "gone" {
            gone = true;
        } else if let Some(n) = token.strip_prefix("ahead ") {
            if let Ok(parsed) = n.trim().parse::<u32>() {
                ahead = parsed;
            }
        } else if let Some(n) = token.strip_prefix("behind ") {
            if let Ok(parsed) = n.trim().parse::<u32>() {
                behind = parsed;
            }
        }
    }

    (ahead, behind, gone)
}

/// Parse output of `git branch --merged <base> --format=%(refname:short)`.
pub fn parse_merged_branches(output: &str) -> HashSet<String> {
    output
        .lines()
        .map(|l| l.trim().trim_start_matches("* ").trim_start_matches("+ "))
        .filter(|l| !l.is_empty())
        .map(ToString::to_string)
        .collect()
}

/// Parse output of `git for-each-ref --format=... refs/heads`.
pub fn parse_for_each_ref(output: &str) -> Vec<ParsedRef> {
    let mut refs = Vec::new();
    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() < 8 {
            continue;
        }

        let name = parts[0].trim().to_string();
        if name.is_empty() {
            continue;
        }
        let is_current = parts[1].trim() == "*";
        let upstream = {
            let u = parts[2].trim();
            if u.is_empty() {
                None
            } else {
                Some(u.to_string())
            }
        };
        let (ahead, behind, upstream_gone) = parse_ahead_behind(parts[3]);
        let last_commit_sha = parts[4].trim().to_string();
        let last_commit_date = parts[5].trim().to_string();
        let last_commit_timestamp = parts[6].trim().parse::<i64>().unwrap_or(0);
        let last_commit_subject = parts[7].trim().to_string();

        refs.push(ParsedRef {
            name,
            is_current,
            upstream,
            upstream_gone,
            ahead,
            behind,
            last_commit_sha,
            last_commit_date,
            last_commit_timestamp,
            last_commit_subject,
        });
    }
    refs
}

/// Classify a branch as `Gone`, `Merged`, or `Active`.
///
/// The base branch itself is always classified as `Active`.
/// `Gone` takes priority over `Merged` so squash-merged branches with deleted
/// upstream refs are clearly surfaced.
pub fn classify_branch(
    branch_name: &str,
    base_branch: &str,
    is_merged: bool,
    upstream_gone: bool,
) -> BranchStatus {
    if branch_name == base_branch {
        return BranchStatus::Active;
    }
    if upstream_gone {
        return BranchStatus::Gone;
    }
    if is_merged {
        return BranchStatus::Merged;
    }
    BranchStatus::Active
}

pub fn is_branch_stale(
    last_commit_timestamp: i64,
    now_timestamp: i64,
    stale_threshold_days: u32,
) -> bool {
    if last_commit_timestamp <= 0 || stale_threshold_days == 0 {
        return false;
    }
    let threshold_secs = i64::from(stale_threshold_days) * 86_400;
    now_timestamp.saturating_sub(last_commit_timestamp) >= threshold_secs
}

/// Scan a tracked repository for local branches, classifications, staleness,
/// and worktree dirty-state metadata.
pub async fn scan_repository(
    repo: &RepoRecord,
    stale_threshold_days: u32,
) -> Result<RepoScanResult, AppError> {
    let repo_root = Path::new(&repo.path);
    let worktrees = list_worktrees_with_status(repo_root).await?;

    let wt_by_branch: HashMap<String, &WorktreeInfo> = worktrees
        .iter()
        .filter_map(|wt| wt.branch.as_ref().map(|b| (b.clone(), wt)))
        .collect();

    let merged_out = GitRunner::run(
        repo_root,
        &[
            "branch",
            "--merged",
            &repo.base_branch,
            "--format=%(refname:short)",
        ],
    )
    .await?;
    let merged_set = if merged_out.success() {
        parse_merged_branches(&merged_out.stdout)
    } else {
        HashSet::new()
    };

    let format_arg = format!("--format={FOR_EACH_REF_FORMAT}");
    let refs_out =
        GitRunner::run_checked(repo_root, &["for-each-ref", &format_arg, "refs/heads"]).await?;
    let parsed_refs = parse_for_each_ref(&refs_out);

    let now_ts = chrono::Utc::now().timestamp();
    let mut branches: Vec<BranchInfo> = parsed_refs
        .into_iter()
        .map(|r| {
            let is_base = r.name == repo.base_branch;
            let status = classify_branch(
                &r.name,
                &repo.base_branch,
                merged_set.contains(&r.name),
                r.upstream_gone,
            );
            let is_stale =
                !is_base && is_branch_stale(r.last_commit_timestamp, now_ts, stale_threshold_days);
            let wt = wt_by_branch.get(&r.name).copied();

            BranchInfo {
                name: r.name,
                is_current: r.is_current,
                is_base,
                upstream: r.upstream,
                upstream_gone: r.upstream_gone,
                ahead: r.ahead,
                behind: r.behind,
                last_commit_sha: r.last_commit_sha,
                last_commit_date: r.last_commit_date,
                last_commit_timestamp: r.last_commit_timestamp,
                last_commit_subject: r.last_commit_subject,
                status,
                is_stale,
                worktree_path: wt.map(|w| w.path.clone()),
                worktree_dirty: wt.is_some_and(|w| w.is_dirty),
                uncommitted_count: wt.map_or(0, |w| w.uncommitted_count),
            }
        })
        .collect();

    branches.sort_by(|a, b| {
        b.is_current
            .cmp(&a.is_current)
            .then_with(|| b.is_base.cmp(&a.is_base))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(RepoScanResult {
        repo_id: repo.id.clone(),
        repo_name: repo.name.clone(),
        repo_path: repo.path.clone(),
        base_branch: repo.base_branch.clone(),
        stale_threshold_days,
        branches,
        worktrees,
    })
}

#[cfg(test)]
mod tests {
    use proptest::prelude::*;

    use super::*;

    async fn init_test_repo(dir: &Path) {
        GitRunner::run_checked(dir, &["init", "-b", "main"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["config", "user.email", "test@bonsai.local"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["config", "user.name", "Bonsai Test"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["config", "commit.gpgsign", "false"])
            .await
            .unwrap();
        std::fs::write(dir.join("README.md"), "# base\n").unwrap();
        GitRunner::run_checked(dir, &["add", "README.md"])
            .await
            .unwrap();
        GitRunner::run_checked(dir, &["commit", "-m", "initial"])
            .await
            .unwrap();
    }

    #[test]
    fn parses_ahead_behind_and_gone() {
        assert_eq!(parse_ahead_behind("[ahead 2, behind 1]"), (2, 1, false));
        assert_eq!(parse_ahead_behind("[ahead 4]"), (4, 0, false));
        assert_eq!(parse_ahead_behind("[behind 3]"), (0, 3, false));
        assert_eq!(parse_ahead_behind("[gone]"), (0, 0, true));
        assert_eq!(parse_ahead_behind(""), (0, 0, false));
    }

    #[test]
    fn classifies_branches_accurately() {
        assert_eq!(
            classify_branch("main", "main", true, true),
            BranchStatus::Active
        );
        assert_eq!(
            classify_branch("feat/squash", "main", false, true),
            BranchStatus::Gone
        );
        assert_eq!(
            classify_branch("feat/done", "main", true, false),
            BranchStatus::Merged
        );
        assert_eq!(
            classify_branch("feat/wip", "main", false, false),
            BranchStatus::Active
        );
    }

    #[tokio::test]
    async fn scan_repository_detects_merged_and_dirty_worktree() {
        let temp = tempfile::tempdir().unwrap();
        init_test_repo(temp.path()).await;

        // Merged branch
        GitRunner::run_checked(temp.path(), &["branch", "feat/merged"])
            .await
            .unwrap();

        // Active branch in clean worktree
        let wt_parent = tempfile::tempdir().unwrap();
        let wt_clean = wt_parent.path().join("clean");
        GitRunner::run_checked(
            temp.path(),
            &[
                "worktree",
                "add",
                "-b",
                "feat/clean-wt",
                &wt_clean.to_string_lossy(),
            ],
        )
        .await
        .unwrap();

        // Dirty worktree branch
        let wt_dirty = wt_parent.path().join("dirty");
        GitRunner::run_checked(
            temp.path(),
            &[
                "worktree",
                "add",
                "-b",
                "feat/dirty-wt",
                &wt_dirty.to_string_lossy(),
            ],
        )
        .await
        .unwrap();
        std::fs::write(wt_dirty.join("dirty.txt"), "uncommitted\n").unwrap();

        let repo = RepoRecord {
            id: "r1".to_string(),
            name: "test".to_string(),
            path: crate::commands::normalize_path(temp.path()).unwrap(),
            base_branch: "main".to_string(),
            created_at: String::new(),
            updated_at: String::new(),
        };

        let result = scan_repository(&repo, 30).await.unwrap();
        let main_b = result.branches.iter().find(|b| b.name == "main").unwrap();
        assert!(main_b.is_current);
        assert!(main_b.is_base);
        assert_eq!(main_b.status, BranchStatus::Active);

        let merged_b = result
            .branches
            .iter()
            .find(|b| b.name == "feat/merged")
            .unwrap();
        assert_eq!(merged_b.status, BranchStatus::Merged);

        let clean_b = result
            .branches
            .iter()
            .find(|b| b.name == "feat/clean-wt")
            .unwrap();
        assert!(clean_b.worktree_path.is_some());
        assert!(!clean_b.worktree_dirty);
        assert_eq!(clean_b.uncommitted_count, 0);

        let dirty_b = result
            .branches
            .iter()
            .find(|b| b.name == "feat/dirty-wt")
            .unwrap();
        assert!(dirty_b.worktree_path.is_some());
        assert!(dirty_b.worktree_dirty);
        assert_eq!(dirty_b.uncommitted_count, 1);
    }

    proptest! {
        #[test]
        fn parse_ahead_behind_roundtrips(ahead in 0u32..500, behind in 0u32..500) {
            let track = format!("[ahead {ahead}, behind {behind}]");
            prop_assert_eq!(parse_ahead_behind(&track), (ahead, behind, false));
        }

        #[test]
        fn classify_branch_always_keeps_base_active(is_merged in any::<bool>(), upstream_gone in any::<bool>()) {
            prop_assert_eq!(classify_branch("main", "main", is_merged, upstream_gone), BranchStatus::Active);
        }

        #[test]
        fn classify_branch_prioritizes_gone_over_merged(is_merged in any::<bool>()) {
            prop_assert_eq!(classify_branch("feat/x", "main", is_merged, true), BranchStatus::Gone);
        }
    }
}
