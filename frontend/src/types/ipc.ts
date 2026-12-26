export interface HealthStatus {
  status: string;
  version: string;
  platform: string;
}

export interface RepoRecord {
  id: string;
  name: string;
  path: string;
  baseBranch: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  staleThresholdDays: number;
  preferredTerminal: string;
  showPrBadges: boolean;
}

export type SessionProvider = "claude" | "gemini";

export interface BranchSessionLink {
  id: string;
  repoId: string;
  branchName: string;
  provider: SessionProvider;
  sessionId: string;
  transcriptPath: string | null;
  worktreePath: string | null;
  createdAt: string;
}

export type BranchStatus = "active" | "merged" | "gone";

export interface WorktreeInfo {
  path: string;
  branch: string | null;
  headSha: string | null;
  isBare: boolean;
  isDetached: boolean;
  isDirty: boolean;
  uncommittedCount: number;
}

export interface BranchInfo {
  name: string;
  isCurrent: boolean;
  isBase: boolean;
  upstream: string | null;
  upstreamGone: boolean;
  ahead: number;
  behind: number;
  lastCommitSha: string;
  lastCommitDate: string;
  lastCommitTimestamp: number;
  lastCommitSubject: string;
  status: BranchStatus;
  isStale: boolean;
  worktreePath: string | null;
  worktreeDirty: boolean;
  uncommittedCount: number;
}

export interface RepoScanResult {
  repoId: string;
  repoName: string;
  repoPath: string;
  baseBranch: string;
  staleThresholdDays: number;
  branches: BranchInfo[];
  worktrees: WorktreeInfo[];
}

export interface DeleteBranchRequest {
  name: string;
  force: boolean;
  removeWorktree: boolean;
}

export interface DeleteBranchOutcome {
  name: string;
  deleted: boolean;
  tipSha: string | null;
  removedWorktree: string | null;
  error: string | null;
}

export interface DeleteBranchesResult {
  outcomes: DeleteBranchOutcome[];
}

export interface RestoredBranch {
  name: string;
  sha: string;
}

export type CommitRefKind = "head" | "branch" | "remote" | "tag";

export interface CommitRef {
  name: string;
  kind: CommitRefKind;
  isHead: boolean;
}

export interface CommitNode {
  sha: string;
  shortSha: string;
  parents: string[];
  refs: CommitRef[];
  subject: string;
  author: string;
  relativeDate: string;
  timestamp: number;
}

export interface PrStatus {
  branchName: string;
  number: number;
  state: string;
  url: string;
  reviewDecision: string | null;
  isDraft: boolean;
}

export interface PrStatusResponse {
  available: boolean;
  reason: string | null;
  pullRequests: PrStatus[];
}

export interface SessionPreviewMessage {
  role: string;
  text: string;
}

export interface SessionPreview {
  provider: SessionProvider;
  sessionId: string;
  firstPrompt: string | null;
  lastMessages: SessionPreviewMessage[];
}

export interface AiSession {
  provider: SessionProvider;
  sessionId: string;
  title: string;
  projectPath: string | null;
  transcriptPath: string | null;
  modifiedAt: string | null;
  modifiedTimestamp: number | null;
  isLive: boolean;
  isExpired: boolean;
  matchedBranch: string | null;
  linkedExplicitly: boolean;
  firstPrompt: string | null;
}

export interface RepoUpdatedPayload {
  repoId: string;
  reason: string;
}

export type UnlistenFn = () => void;

export interface BonsaiMockIpc {
  healthCheck?: () => Promise<HealthStatus> | HealthStatus;
  pickRepoFolder?: () => Promise<string | null> | string | null;
  addRepo?: (path: string) => Promise<RepoRecord> | RepoRecord;
  removeRepo?: (repoId: string) => Promise<void> | void;
  listRepos?: () => Promise<RepoRecord[]> | RepoRecord[];
  updateRepoBaseBranch?: (repoId: string, baseBranch: string) => Promise<RepoRecord> | RepoRecord;
  getSettings?: () => Promise<UserSettings> | UserSettings;
  updateSettings?: (settings: UserSettings) => Promise<UserSettings> | UserSettings;
  scanRepo?: (repoId: string) => Promise<RepoScanResult> | RepoScanResult;
  scanAllRepos?: () => Promise<RepoScanResult[]> | RepoScanResult[];
  fetchRepo?: (repoId: string) => Promise<RepoScanResult> | RepoScanResult;
  deleteBranches?: (
    repoId: string,
    requests: DeleteBranchRequest[],
  ) => Promise<DeleteBranchesResult> | DeleteBranchesResult;
  restoreBranch?: (
    repoId: string,
    name: string,
    sha: string,
  ) => Promise<RestoredBranch> | RestoredBranch;
  getGitTree?: (repoId: string, limit?: number) => Promise<CommitNode[]> | CommitNode[];
  getPrStatuses?: (repoId: string) => Promise<PrStatusResponse> | PrStatusResponse;
  discoverSessions?: (repoId: string) => Promise<AiSession[]> | AiSession[];
  getSessionPreview?: (
    provider: SessionProvider,
    sessionId: string,
    transcriptPath: string,
  ) => Promise<SessionPreview> | SessionPreview;
  linkSession?: (
    repoId: string,
    branchName: string,
    provider: SessionProvider,
    sessionId: string,
    transcriptPath: string | null,
    worktreePath: string | null,
  ) => Promise<BranchSessionLink> | BranchSessionLink;
  unlinkSession?: (
    repoId: string,
    branchName: string,
    provider: SessionProvider,
    sessionId: string,
  ) => Promise<void> | void;
  resumeSessionInTerminal?: (
    provider: SessionProvider,
    sessionId: string,
    cwd: string,
    terminal: string | null,
  ) => Promise<void> | void;
  onRepoUpdated?: (handler: (payload: RepoUpdatedPayload) => void) => UnlistenFn;
}

declare global {
  interface Window {
    __BONSAI_MOCK_IPC__?: BonsaiMockIpc;
    __TAURI_INTERNALS__?: unknown;
  }
}
