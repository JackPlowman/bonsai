pub mod git;
pub mod repo;
pub mod session;

use serde::{Deserialize, Serialize};

pub use git::{
    BranchInfo, BranchStatus, CommitNode, CommitRef, CommitRefKind, DeleteBranchOutcome,
    DeleteBranchRequest, DeleteBranchesResult, PrStatus, PrStatusResponse, RepoScanResult,
    RestoredBranch, WorktreeInfo,
};
pub use repo::{BranchSessionLink, RepoRecord, SessionProvider, UserSettings};
pub use session::{AiSession, SessionPreview, SessionPreviewMessage};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub status: String,
    pub version: String,
    pub platform: String,
}
