use std::path::Path;

use tokio::process::Command;

use crate::error::AppError;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitOutput {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
}

impl GitOutput {
    pub fn success(&self) -> bool {
        self.exit_code == Some(0)
    }
}

/// Async runner wrapping the user's installed system `git` binary.
///
/// Always sets `GIT_TERMINAL_PROMPT=0` so spawned processes never hang waiting
/// for interactive credentials, and on Windows sets `CREATE_NO_WINDOW`
/// (`0x0800_0000`) so console windows never flash.
#[derive(Debug, Clone, Copy, Default)]
pub struct GitRunner;

impl GitRunner {
    pub fn build_command(cwd: &Path, args: &[&str]) -> Command {
        let mut cmd = Command::new("git");
        cmd.current_dir(cwd)
            .args(args)
            .env("GIT_TERMINAL_PROMPT", "0");

        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        cmd
    }

    pub async fn run(cwd: &Path, args: &[&str]) -> Result<GitOutput, AppError> {
        let output = Self::build_command(cwd, args)
            .output()
            .await
            .map_err(|err| AppError::Git(format!("Failed to execute git {:?}: {err}", args)))?;

        Ok(GitOutput {
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
            exit_code: output.status.code(),
        })
    }

    pub async fn run_checked(cwd: &Path, args: &[&str]) -> Result<String, AppError> {
        let output = Self::run(cwd, args).await?;
        if !output.success() {
            let stderr = output.stderr.trim();
            return Err(AppError::Git(format!(
                "git {:?} failed: {}",
                args,
                if stderr.is_empty() {
                    "unknown error"
                } else {
                    stderr
                }
            )));
        }

        Ok(output.stdout.trim().to_string())
    }

    /// Manually fetch and prune remote-tracking branches.
    ///
    /// Must only be invoked on explicit user action — never on app launch or
    /// file-watcher events.
    pub async fn fetch_prune(cwd: &Path) -> Result<String, AppError> {
        Self::run_checked(cwd, &["fetch", "--prune"]).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn run_checked_executes_git_and_captures_stdout() {
        let temp = tempfile::tempdir().unwrap();
        GitRunner::run_checked(temp.path(), &["init", "-b", "main"])
            .await
            .unwrap();
        let branch = GitRunner::run_checked(temp.path(), &["branch", "--show-current"])
            .await
            .unwrap();
        assert_eq!(branch, "main");
    }

    #[tokio::test]
    async fn run_reports_nonzero_exit_without_panicking() {
        let temp = tempfile::tempdir().unwrap();
        let out = GitRunner::run(temp.path(), &["rev-parse", "--show-toplevel"])
            .await
            .unwrap();
        assert!(!out.success());
        assert!(out.exit_code.is_some());

        let err = GitRunner::run_checked(temp.path(), &["rev-parse", "--show-toplevel"]).await;
        assert!(matches!(err, Err(AppError::Git(_))));
    }

    #[tokio::test]
    async fn fetch_prune_prunes_deleted_remote_branch() {
        let bare = tempfile::tempdir().unwrap();
        GitRunner::run_checked(bare.path(), &["init", "--bare", "-b", "main"])
            .await
            .unwrap();

        let seed = tempfile::tempdir().unwrap();
        GitRunner::run_checked(seed.path(), &["init", "-b", "main"])
            .await
            .unwrap();
        GitRunner::run_checked(seed.path(), &["config", "user.email", "test@bonsai.local"])
            .await
            .unwrap();
        GitRunner::run_checked(seed.path(), &["config", "user.name", "Bonsai Test"])
            .await
            .unwrap();
        GitRunner::run_checked(seed.path(), &["config", "commit.gpgsign", "false"])
            .await
            .unwrap();
        std::fs::write(seed.path().join("README.md"), "# seed\n").unwrap();
        GitRunner::run_checked(seed.path(), &["add", "README.md"])
            .await
            .unwrap();
        GitRunner::run_checked(seed.path(), &["commit", "-m", "initial"])
            .await
            .unwrap();
        GitRunner::run_checked(
            seed.path(),
            &["remote", "add", "origin", &bare.path().to_string_lossy()],
        )
        .await
        .unwrap();
        GitRunner::run_checked(seed.path(), &["push", "-u", "origin", "main"])
            .await
            .unwrap();
        GitRunner::run_checked(seed.path(), &["checkout", "-b", "feat/temp"])
            .await
            .unwrap();
        GitRunner::run_checked(seed.path(), &["push", "-u", "origin", "feat/temp"])
            .await
            .unwrap();

        let clone = tempfile::tempdir().unwrap();
        GitRunner::run_checked(
            clone.path(),
            &["clone", &bare.path().to_string_lossy(), "repo"],
        )
        .await
        .unwrap();
        let repo_path = clone.path().join("repo");
        GitRunner::run_checked(&repo_path, &["fetch", "origin"])
            .await
            .unwrap();

        let before =
            GitRunner::run_checked(&repo_path, &["branch", "-r", "--format=%(refname:short)"])
                .await
                .unwrap();
        assert!(before.contains("origin/feat/temp"));

        GitRunner::run_checked(seed.path(), &["push", "origin", "--delete", "feat/temp"])
            .await
            .unwrap();
        GitRunner::fetch_prune(&repo_path).await.unwrap();

        let after =
            GitRunner::run_checked(&repo_path, &["branch", "-r", "--format=%(refname:short)"])
                .await
                .unwrap();
        assert!(!after.contains("origin/feat/temp"));
    }
}
