use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::sessions::claude::claude_config_dir;
use crate::sessions::gemini::gemini_home_dir;

/// Event name emitted to the frontend when repository or session files change.
pub const REPO_UPDATED_EVENT: &str = "repo-updated";

/// Default trailing debounce duration for filesystem events.
pub const DEFAULT_DEBOUNCE: Duration = Duration::from_millis(500);

/// Payload emitted with the `repo-updated` event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoUpdatedPayload {
    pub repo_id: String,
    pub reason: String,
}

type UpdateCallback = Arc<dyn Fn(RepoUpdatedPayload) + Send + Sync + 'static>;

enum WatcherMessage {
    Paths(Vec<PathBuf>),
    Shutdown,
}

struct SharedState {
    /// Maps `repo_id` -> watched `.git` directory path.
    repos: HashMap<String, PathBuf>,
    /// Watched AI session root directories (`~/.claude/projects`, `~/.gemini/tmp`).
    session_dirs: Vec<PathBuf>,
}

/// Manages OS-native filesystem watchers for tracked Git repositories and AI session
/// transcripts. Emits debounced `repo-updated` payloads and never triggers `git fetch --prune`.
pub struct RepoWatcher {
    watcher: Mutex<RecommendedWatcher>,
    state: Arc<Mutex<SharedState>>,
    tx: mpsc::Sender<WatcherMessage>,
}

impl Drop for RepoWatcher {
    fn drop(&mut self) {
        let _ = self.tx.send(WatcherMessage::Shutdown);
    }
}

/// Resolve the `.git` directory for a repository root or linked worktree.
pub fn resolve_git_dir(repo_path: &Path) -> Option<PathBuf> {
    let dot_git = repo_path.join(".git");
    if dot_git.is_dir() {
        return Some(dunce::canonicalize(&dot_git).unwrap_or(dot_git));
    }
    if dot_git.is_file() {
        let content = std::fs::read_to_string(&dot_git).ok()?;
        let gitdir = content
            .lines()
            .find_map(|line| line.strip_prefix("gitdir:"))?;
        let trimmed = gitdir.trim();
        let candidate = Path::new(trimmed);
        let resolved = if candidate.is_absolute() {
            candidate.to_path_buf()
        } else {
            repo_path.join(candidate)
        };
        if resolved.is_dir() {
            return Some(dunce::canonicalize(&resolved).unwrap_or(resolved));
        }
    }
    None
}

fn is_ignored_path(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("lock"))
}

fn classify_paths(paths: &[PathBuf], state: &SharedState) -> Vec<RepoUpdatedPayload> {
    let mut updates = HashSet::new();
    let mut session_changed = false;

    for raw_path in paths {
        if is_ignored_path(raw_path) {
            continue;
        }
        let normalized = dunce::canonicalize(raw_path).unwrap_or_else(|_| raw_path.clone());

        for (repo_id, git_dir) in &state.repos {
            if normalized.starts_with(git_dir) {
                updates.insert((repo_id.clone(), "git"));
            }
        }

        if state
            .session_dirs
            .iter()
            .any(|dir| normalized.starts_with(dir))
        {
            session_changed = true;
        }
    }

    if session_changed {
        for repo_id in state.repos.keys() {
            updates.insert((repo_id.clone(), "sessions"));
        }
    }

    updates
        .into_iter()
        .map(|(repo_id, reason)| RepoUpdatedPayload {
            repo_id,
            reason: reason.to_string(),
        })
        .collect()
}

fn should_forward_event(event: &Event) -> bool {
    !matches!(event.kind, EventKind::Access(_)) && !event.paths.is_empty()
}

impl RepoWatcher {
    /// Create a watcher that forwards debounced `RepoUpdatedPayload` events to `on_update`.
    pub fn with_callback(on_update: UpdateCallback, debounce: Duration) -> Result<Self, AppError> {
        let state = Arc::new(Mutex::new(SharedState {
            repos: HashMap::new(),
            session_dirs: Vec::new(),
        }));
        let (tx, rx) = mpsc::channel::<WatcherMessage>();
        let event_tx = tx.clone();

        let watcher = RecommendedWatcher::new(
            move |result: notify::Result<Event>| {
                if let Ok(event) = result {
                    if should_forward_event(&event) {
                        let _ = event_tx.send(WatcherMessage::Paths(event.paths));
                    }
                }
            },
            Config::default(),
        )
        .map_err(|err| AppError::Internal(format!("Failed to initialize file watcher: {err}")))?;

        let worker_state = Arc::clone(&state);
        thread::Builder::new()
            .name("bonsai-file-watcher".to_string())
            .spawn(move || {
                let mut pending: HashMap<(String, String), Instant> = HashMap::new();

                loop {
                    let wait = pending
                        .values()
                        .min()
                        .map(|deadline| deadline.saturating_duration_since(Instant::now()));

                    let msg = match wait {
                        Some(duration) => match rx.recv_timeout(duration) {
                            Ok(m) => Some(m),
                            Err(RecvTimeoutError::Timeout) => None,
                            Err(RecvTimeoutError::Disconnected) => break,
                        },
                        None => match rx.recv() {
                            Ok(m) => Some(m),
                            Err(_) => break,
                        },
                    };

                    match msg {
                        Some(WatcherMessage::Paths(paths)) => {
                            let classified = match worker_state.lock() {
                                Ok(guard) => classify_paths(&paths, &guard),
                                Err(_) => continue,
                            };
                            let deadline = Instant::now() + debounce;
                            for payload in classified {
                                pending.insert((payload.repo_id, payload.reason), deadline);
                            }
                        }
                        Some(WatcherMessage::Shutdown) => break,
                        None => {}
                    }

                    let now = Instant::now();
                    let ready: Vec<(String, String)> = pending
                        .iter()
                        .filter(|(_, deadline)| **deadline <= now)
                        .map(|(key, _)| key.clone())
                        .collect();

                    for key in ready {
                        pending.remove(&key);
                        on_update(RepoUpdatedPayload {
                            repo_id: key.0,
                            reason: key.1,
                        });
                    }
                }
            })
            .map_err(|err| AppError::Internal(format!("Failed to spawn watcher thread: {err}")))?;

        Ok(Self {
            watcher: Mutex::new(watcher),
            state,
            tx,
        })
    }

    /// Start watching a repository's `.git` metadata directory.
    pub fn watch_repo(&self, repo_id: &str, repo_path: &Path) -> Result<(), AppError> {
        let Some(git_dir) = resolve_git_dir(repo_path) else {
            return Ok(());
        };

        let mut watcher = self
            .watcher
            .lock()
            .map_err(|_| AppError::Internal("Watcher lock poisoned".to_string()))?;
        watcher
            .watch(&git_dir, RecursiveMode::Recursive)
            .map_err(|err| {
                AppError::Internal(format!("Failed to watch '{}': {err}", git_dir.display()))
            })?;

        if let Ok(mut guard) = self.state.lock() {
            guard.repos.insert(repo_id.to_string(), git_dir);
        }
        Ok(())
    }

    /// Stop watching a repository's `.git` metadata directory.
    pub fn unwatch_repo(&self, repo_id: &str) {
        let removed_path = self
            .state
            .lock()
            .ok()
            .and_then(|mut guard| guard.repos.remove(repo_id));

        if let Some(git_dir) = removed_path {
            if let Ok(mut watcher) = self.watcher.lock() {
                let _ = watcher.unwatch(&git_dir);
            }
        }
    }

    /// Start watching a local AI session directory if it exists on disk.
    pub fn watch_session_dir(&self, dir: &Path) -> Result<(), AppError> {
        if !dir.is_dir() {
            return Ok(());
        }
        let normalized = dunce::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
        let mut watcher = self
            .watcher
            .lock()
            .map_err(|_| AppError::Internal("Watcher lock poisoned".to_string()))?;
        watcher
            .watch(&normalized, RecursiveMode::Recursive)
            .map_err(|err| {
                AppError::Internal(format!(
                    "Failed to watch session dir '{}': {err}",
                    normalized.display()
                ))
            })?;

        if let Ok(mut guard) = self.state.lock() {
            if !guard.session_dirs.contains(&normalized) {
                guard.session_dirs.push(normalized);
            }
        }
        Ok(())
    }

    /// Watch default Claude Code and Gemini CLI session directories if present.
    pub fn watch_default_session_dirs(&self) {
        if let Some(claude_dir) = claude_config_dir(None) {
            let _ = self.watch_session_dir(&claude_dir.join("projects"));
        }
        if let Some(gemini_dir) = gemini_home_dir(None) {
            let _ = self.watch_session_dir(&gemini_dir.join("tmp"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_git_dir_handles_directory_and_worktree_file() {
        let temp = tempfile::tempdir().unwrap();
        let git_dir = temp.path().join(".git");
        std::fs::create_dir(&git_dir).unwrap();
        assert_eq!(
            resolve_git_dir(temp.path()).unwrap(),
            dunce::canonicalize(&git_dir).unwrap()
        );

        let wt = tempfile::tempdir().unwrap();
        let external_git = temp.path().join("worktree-git");
        std::fs::create_dir(&external_git).unwrap();
        std::fs::write(
            wt.path().join(".git"),
            format!("gitdir: {}\n", external_git.display()),
        )
        .unwrap();
        assert_eq!(
            resolve_git_dir(wt.path()).unwrap(),
            dunce::canonicalize(&external_git).unwrap()
        );
    }

    #[test]
    fn classify_paths_ignores_lock_files_and_maps_git_and_session_events() {
        let state = SharedState {
            repos: HashMap::from([("repo-1".to_string(), PathBuf::from("/repos/app/.git"))]),
            session_dirs: vec![PathBuf::from("/home/dev/.claude/projects")],
        };

        let lock_only = vec![PathBuf::from("/repos/app/.git/index.lock")];
        assert!(classify_paths(&lock_only, &state).is_empty());

        let git_paths = vec![
            PathBuf::from("/repos/app/.git/HEAD"),
            PathBuf::from("/repos/app/.git/refs/heads/main"),
        ];
        let git_updates = classify_paths(&git_paths, &state);
        assert_eq!(
            git_updates,
            vec![RepoUpdatedPayload {
                repo_id: "repo-1".to_string(),
                reason: "git".to_string(),
            }]
        );

        let session_paths = vec![PathBuf::from("/home/dev/.claude/projects/app/abc.jsonl")];
        let session_updates = classify_paths(&session_paths, &state);
        assert_eq!(
            session_updates,
            vec![RepoUpdatedPayload {
                repo_id: "repo-1".to_string(),
                reason: "sessions".to_string(),
            }]
        );
    }

    #[test]
    fn watcher_emits_debounced_updates_and_respects_unwatch() {
        let repo_dir = tempfile::tempdir().unwrap();
        let git_dir = repo_dir.path().join(".git");
        std::fs::create_dir(&git_dir).unwrap();

        let (tx, rx) = mpsc::channel();
        let watcher = RepoWatcher::with_callback(
            Arc::new(move |payload| {
                let _ = tx.send(payload);
            }),
            Duration::from_millis(100),
        )
        .unwrap();

        watcher.watch_repo("repo-test", repo_dir.path()).unwrap();

        std::fs::write(git_dir.join("HEAD"), "ref: refs/heads/main\n").unwrap();
        std::fs::write(git_dir.join("description"), "updated\n").unwrap();

        let event = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        assert_eq!(event.repo_id, "repo-test");
        assert_eq!(event.reason, "git");

        watcher.unwatch_repo("repo-test");
        // Drain any trailing event before asserting unwatch silences future updates.
        while rx.recv_timeout(Duration::from_millis(200)).is_ok() {}
        std::fs::write(git_dir.join("HEAD"), "ref: refs/heads/feature\n").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(350)).is_err());
    }

    #[test]
    fn watcher_emits_session_update_for_tracked_repos() {
        let repo_dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(repo_dir.path().join(".git")).unwrap();
        let sessions_dir = tempfile::tempdir().unwrap();

        let (tx, rx) = mpsc::channel();
        let watcher = RepoWatcher::with_callback(
            Arc::new(move |payload| {
                let _ = tx.send(payload);
            }),
            Duration::from_millis(100),
        )
        .unwrap();

        watcher.watch_repo("repo-s", repo_dir.path()).unwrap();
        watcher.watch_session_dir(sessions_dir.path()).unwrap();

        std::fs::write(sessions_dir.path().join("sess.jsonl"), "{}\n").unwrap();

        let event = rx.recv_timeout(Duration::from_secs(3)).unwrap();
        assert_eq!(event.repo_id, "repo-s");
        assert_eq!(event.reason, "sessions");
    }
}
