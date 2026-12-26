use std::path::Path;

use crate::error::AppError;
use crate::git::GitRunner;
use crate::models::{CommitNode, CommitRef, CommitRefKind, RepoRecord};

const GIT_LOG_FORMAT: &str = "--format=%H%x1f%P%x1f%D%x1f%s%x1f%an%x1f%ar%x1f%at";
const DEFAULT_LIMIT: u32 = 200;
const MAX_LIMIT: u32 = 2000;

/// Parse `%D` ref decoration list into typed `CommitRef` pills.
pub fn parse_ref_decorations(raw: &str) -> Vec<CommitRef> {
    let mut refs = Vec::new();
    for item in raw.split(',') {
        let token = item.trim();
        if token.is_empty() {
            continue;
        }
        if let Some(branch) = token.strip_prefix("HEAD -> ") {
            refs.push(CommitRef {
                name: branch.trim().to_string(),
                kind: CommitRefKind::Branch,
                is_head: true,
            });
        } else if token == "HEAD" {
            refs.push(CommitRef {
                name: "HEAD".to_string(),
                kind: CommitRefKind::Head,
                is_head: true,
            });
        } else if let Some(tag) = token.strip_prefix("tag: ") {
            refs.push(CommitRef {
                name: tag.trim().to_string(),
                kind: CommitRefKind::Tag,
                is_head: false,
            });
        } else if token.contains('/') && token.starts_with("origin/") {
            refs.push(CommitRef {
                name: token.to_string(),
                kind: CommitRefKind::Remote,
                is_head: false,
            });
        } else {
            refs.push(CommitRef {
                name: token.to_string(),
                kind: CommitRefKind::Branch,
                is_head: false,
            });
        }
    }
    refs
}

/// Parse output of `git log --all --parents --date-order -n <limit> --format=%H%x1f%P%x1f%D%x1f%s%x1f%an%x1f%ar%x1f%at`.
pub fn parse_git_log_dag(output: &str) -> Vec<CommitNode> {
    let mut nodes = Vec::new();
    for raw_line in output.lines() {
        let line = raw_line.trim_end_matches('\r');
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() < 7 {
            continue;
        }
        let sha = parts[0].trim().to_string();
        if sha.is_empty() {
            continue;
        }
        let short_sha = sha.chars().take(7).collect();
        let parents = parts[1]
            .split_whitespace()
            .filter(|p| !p.is_empty())
            .map(ToString::to_string)
            .collect();
        let refs = parse_ref_decorations(parts[2]);
        let subject = parts[3].trim().to_string();
        let author = parts[4].trim().to_string();
        let relative_date = parts[5].trim().to_string();
        let timestamp = parts[6].trim().parse::<i64>().unwrap_or(0);

        nodes.push(CommitNode {
            sha,
            short_sha,
            parents,
            refs,
            subject,
            author,
            relative_date,
            timestamp,
        });
    }
    nodes
}

pub async fn get_git_tree_impl(
    repo: &RepoRecord,
    limit: Option<u32>,
) -> Result<Vec<CommitNode>, AppError> {
    let clamped = limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    let limit_str = clamped.to_string();
    let repo_root = Path::new(&repo.path);
    let out = GitRunner::run_checked(
        repo_root,
        &[
            "log",
            "--all",
            "--parents",
            "--date-order",
            "-n",
            &limit_str,
            GIT_LOG_FORMAT,
        ],
    )
    .await?;
    Ok(parse_git_log_dag(&out))
}

#[cfg(test)]
mod tests {
    use proptest::prelude::*;

    use super::*;

    #[test]
    fn parses_ref_decorations_kinds() {
        let refs = parse_ref_decorations("HEAD -> main, origin/main, tag: v1.0.0, feat/tree");
        assert_eq!(refs.len(), 4);
        assert_eq!(refs[0].kind, CommitRefKind::Branch);
        assert!(refs[0].is_head);
        assert_eq!(refs[0].name, "main");
        assert_eq!(refs[1].kind, CommitRefKind::Remote);
        assert_eq!(refs[2].kind, CommitRefKind::Tag);
        assert_eq!(refs[2].name, "v1.0.0");
        assert_eq!(refs[3].kind, CommitRefKind::Branch);
        assert!(!refs[3].is_head);
    }

    #[tokio::test]
    async fn get_git_tree_captures_merge_commit_parents() {
        let temp = tempfile::tempdir().unwrap();
        GitRunner::run_checked(temp.path(), &["init", "-b", "main"])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["config", "user.email", "test@bonsai.local"])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["config", "user.name", "Bonsai Test"])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["config", "commit.gpgsign", "false"])
            .await
            .unwrap();
        std::fs::write(temp.path().join("a.txt"), "1\n").unwrap();
        GitRunner::run_checked(temp.path(), &["add", "."])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["commit", "-m", "root"])
            .await
            .unwrap();

        GitRunner::run_checked(temp.path(), &["checkout", "-b", "feat/x"])
            .await
            .unwrap();
        std::fs::write(temp.path().join("b.txt"), "2\n").unwrap();
        GitRunner::run_checked(temp.path(), &["add", "."])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["commit", "-m", "feature commit"])
            .await
            .unwrap();

        GitRunner::run_checked(temp.path(), &["checkout", "main"])
            .await
            .unwrap();
        std::fs::write(temp.path().join("c.txt"), "3\n").unwrap();
        GitRunner::run_checked(temp.path(), &["add", "."])
            .await
            .unwrap();
        GitRunner::run_checked(temp.path(), &["commit", "-m", "main commit"])
            .await
            .unwrap();

        GitRunner::run_checked(
            temp.path(),
            &["merge", "--no-ff", "feat/x", "-m", "merge feat/x"],
        )
        .await
        .unwrap();

        let repo = RepoRecord {
            id: "r1".to_string(),
            name: "dag".to_string(),
            path: crate::commands::normalize_path(temp.path()).unwrap(),
            base_branch: "main".to_string(),
            created_at: String::new(),
            updated_at: String::new(),
        };

        let nodes = get_git_tree_impl(&repo, Some(50)).await.unwrap();
        assert_eq!(nodes.len(), 4);
        assert_eq!(nodes[0].subject, "merge feat/x");
        assert_eq!(nodes[0].parents.len(), 2);
        assert_eq!(nodes[0].short_sha.len(), 7);
        assert!(nodes[0].refs.iter().any(|r| r.name == "main" && r.is_head));
    }

    proptest! {
        #[test]
        fn parse_git_log_dag_roundtrips_commit_count_and_parents(
            commits in prop::collection::vec(
                ("[0-9a-f]{40}", prop::collection::vec("[0-9a-f]{40}", 0..3), "[a-zA-Z0-9 ]{1,30}", "[a-zA-Z ]{1,15}", 0i64..2_000_000_000i64),
                0..25
            )
        ) {
            let mut text = String::new();
            for (sha, parents, subject, author, ts) in &commits {
                let p = parents.join(" ");
                text.push_str(&format!("{sha}\x1f{p}\x1f\x1f{subject}\x1f{author}\x1f1 day ago\x1f{ts}\n"));
            }
            let parsed = parse_git_log_dag(&text);
            prop_assert_eq!(parsed.len(), commits.len());
            for (node, (sha, parents, _, _, ts)) in parsed.iter().zip(commits.iter()) {
                prop_assert_eq!(&node.sha, sha);
                prop_assert_eq!(node.parents.len(), parents.len());
                prop_assert_eq!(node.timestamp, *ts);
            }
        }
    }
}
