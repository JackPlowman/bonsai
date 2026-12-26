use serde::{Deserialize, Serialize};

use crate::models::SessionProvider;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPreviewMessage {
    pub role: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPreview {
    pub provider: SessionProvider,
    pub session_id: String,
    pub first_prompt: Option<String>,
    pub last_messages: Vec<SessionPreviewMessage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSession {
    pub provider: SessionProvider,
    pub session_id: String,
    pub title: String,
    pub project_path: Option<String>,
    pub transcript_path: Option<String>,
    pub modified_at: Option<String>,
    pub modified_timestamp: Option<i64>,
    pub is_live: bool,
    pub is_expired: bool,
    pub matched_branch: Option<String>,
    pub linked_explicitly: bool,
    pub first_prompt: Option<String>,
}
