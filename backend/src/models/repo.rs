use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoRecord {
    pub id: String,
    pub name: String,
    pub path: String,
    pub base_branch: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSettings {
    pub stale_threshold_days: u32,
    pub preferred_terminal: String,
    pub show_pr_badges: bool,
}

impl Default for UserSettings {
    fn default() -> Self {
        let preferred_terminal = if cfg!(target_os = "windows") {
            "wt.exe".to_string()
        } else {
            "Terminal.app".to_string()
        };

        Self {
            stale_threshold_days: 30,
            preferred_terminal,
            show_pr_badges: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SessionProvider {
    Claude,
    Gemini,
}

impl SessionProvider {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Gemini => "gemini",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "claude" => Some(Self::Claude),
            "gemini" => Some(Self::Gemini),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchSessionLink {
    pub id: String,
    pub repo_id: String,
    pub branch_name: String,
    pub provider: SessionProvider,
    pub session_id: String,
    pub transcript_path: Option<String>,
    pub worktree_path: Option<String>,
    pub created_at: String,
}
