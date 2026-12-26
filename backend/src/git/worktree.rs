use std::path::Path;

use tokio::task::JoinSet;

use crate::commands::normalize_path;
use crate::error::AppError;
use crate::git::GitRunner;
use crate::models::WorktreeInfo;

/// Parse output of `git worktree list --porcelain` into raw `WorktreeInfo` records.
pub fn parse_worktree_porcelain(output: &str) -> Vec<WorktreeInfo> {
    let mut worktrees = Vec::new();
    let mut current: Option<WorktreeInfo> = None;

    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        if line.is_empty() {
            if let Some(wt) = current.take() {
                worktrees.push(wt);
            }
            continue;
        }

        if let Some(path) = line.strip_prefix("worktree ") {
            if let Some(wt) = current.take() {
                worktrees.push(wt);
            }
            current = Some(WorktreeInfo {
                path: path.to_string(),
                branch: None,
                head_sha: None,
                is_bare: false,
                is_detached: false,
                is_dirty: false,
                uncommitted_count: 0,
            });
        } else if let Some(wt) = current.as_mut() {
            if let Some(head) = line.strip_prefix("HEAD ") {
                wt.head_sha = Some(head.to_string());
            } else if let Some(branch_ref) = line.strip_prefix("branch ") {
                let short = branch_ref.strip_prefix("refs/heads/").unwrap_or(branch_ref);
                wt.branch = Some(short.to_string());
            } else if line == "bare" {
                wt.is_bare = true;
            } else if line == "detached" {
                wt.is_detached = true;
            }
        }
    }

    if let Some(wt) = current.take() {
        worktrees.push(wt);
    }

    worktrees
}

/// Count non-empty status lines from `git -C <worktree_path> status --porcelain`.
pub fn count_porcelain_changes(output: &str) -> usize {
    output
        .lines()
        .filter(|line| !line.trim_end_matches('\r').is_empty())
        .count()
}

/// List all worktrees for a repository with normalized paths and dirty-state counts.
pub async fn list_worktrees_with_status(repo_root: &Path) -> Result<Vec<WorktreeInfo>, AppError> {
    let raw = GitRunner::run_checked(repo_root, &["worktree", "list", "--porcelain"]).await?;
    let parsed = parse_worktree_porcelain(&raw);

    let mut set = JoinSet::new();
    for (idx, mut wt) in parsed.into_iter().enumerate() {
        set.spawn(async move {
            let wt_path = Path::new(&wt.path);
            if let Ok(normalized) = normalize_path(wt_path) {
                wt.path = normalized;
            }

            if !wt.is_bare && Path::new(&wt.path).exists() {
                if let Ok(status_out) =
                    GitRunner::run_checked(Path::new(&wt.path), &["status", "--porcelain"]).await
                {
                    let count = count_porcelain_changes(&status_out);
                    wt.uncommitted_count = count;
                    wt.is_dirty = count > 0;
                }
            }

            (idx, wt)
        });
    }

    let mut indexed = Vec::new();
    while let Some(joined) = set.join_next().await {
        if let Ok(item) = joined {
            indexed.push(item);
        }
    }
    indexed.sort_by_key(|(idx, _)| *idx);
    Ok(indexed.into_iter().map(|(_, wt)| wt).collect())
}

#[cfg(test)]
mod tests {
    use proptest::prelude::*;

    use super::*;

    #[test]
    fn parses_multiple_worktrees_including_detached_and_bare() {
        let sample = "\
worktree /repo
HEAD abc123
branch refs/heads/main

worktree /repo-feat
HEAD def456
branch refs/heads/feat/ui

worktree /repo-det
HEAD 789012
detached

worktree /repo-bare
bare
";
        let wts = parse_worktree_porcelain(sample);
        assert_eq!(wts.len(), 4);
        assert_eq!(wts[0].branch.as_deref(), Some("main"));
        assert_eq!(wts[1].branch.as_deref(), Some("feat/ui"));
        assert!(wts[2].is_detached);
        assert!(wts[3].is_bare);
    }

    #[test]
    fn counts_porcelain_changes_ignoring_blank_lines() {
        let sample = " M src/lib.rs\n?? untracked.txt\n\n";
        assert_eq!(count_porcelain_changes(sample), 2);
        assert_eq!(count_porcelain_changes(""), 0);
        assert_eq!(count_porcelain_changes("\n\r\n"), 0);
    }

    proptest! {
        #[test]
        fn count_porcelain_changes_matches_non_empty_lines(lines in prop::collection::vec("[ A-Z?]{0,20}", 0..50)) {
            let expected = lines.iter().filter(|l| !l.is_empty()).count();
            let joined = lines.join("\n");
            prop_assert_eq!(count_porcelain_changes(&joined), expected);
        }

        #[test]
        fn parse_worktree_porcelain_preserves_branch_count(branches in prop::collection::vec("[a-z0-9/_-]{1,20}", 0..10)) {
            let mut text = String::new();
            for (i, b) in branches.iter().enumerate() {
                text.push_str(&format!("worktree /wt/{i}\nHEAD deadbeef\nbranch refs/heads/{b}\n\n"));
            }
            let parsed = parse_worktree_porcelain(&text);
            prop_assert_eq!(parsed.len(), branches.len());
            for (wt, expected_branch) in parsed.iter().zip(branches.iter()) {
                prop_assert_eq!(wt.branch.as_deref(), Some(expected_branch.as_str()));
            }
        }
    }
}
