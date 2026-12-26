import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";

import type {
  AiSession,
  BonsaiMockIpc,
  BranchSessionLink,
  CommitNode,
  DeleteBranchesResult,
  DeleteBranchRequest,
  HealthStatus,
  PrStatusResponse,
  RepoRecord,
  RepoScanResult,
  RepoUpdatedPayload,
  RestoredBranch,
  SessionPreview,
  SessionProvider,
  UnlistenFn,
  UserSettings,
} from "@/types/ipc";

function getMock(): BonsaiMockIpc | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  return window.__BONSAI_MOCK_IPC__;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function unavailable(command: string): Error {
  return new Error(`Tauri backend command '${command}' is unavailable in standalone browser mode.`);
}

export async function healthCheck(): Promise<HealthStatus> {
  const mock = getMock()?.healthCheck;
  if (mock) {
    return await mock();
  }
  if (isTauriRuntime()) {
    return await invoke<HealthStatus>("health_check");
  }
  throw unavailable("health_check");
}

export async function pickRepoFolder(): Promise<string | null> {
  const mock = getMock()?.pickRepoFolder;
  if (mock) {
    return await mock();
  }
  if (isTauriRuntime()) {
    const selected = await open({ directory: true, multiple: false, title: "Add Git Repository" });
    return typeof selected === "string" ? selected : null;
  }
  throw unavailable("pick_repo_folder");
}

export async function addRepo(path: string): Promise<RepoRecord> {
  const mock = getMock()?.addRepo;
  if (mock) {
    return await mock(path);
  }
  if (isTauriRuntime()) {
    return await invoke<RepoRecord>("add_repo", { path });
  }
  throw unavailable("add_repo");
}

export async function removeRepo(repoId: string): Promise<void> {
  const mock = getMock()?.removeRepo;
  if (mock) {
    await mock(repoId);
    return;
  }
  if (isTauriRuntime()) {
    await invoke<void>("remove_repo", { repoId });
    return;
  }
  throw unavailable("remove_repo");
}

export async function listRepos(): Promise<RepoRecord[]> {
  const mock = getMock()?.listRepos;
  if (mock) {
    return await mock();
  }
  if (isTauriRuntime()) {
    return await invoke<RepoRecord[]>("list_repos");
  }
  throw unavailable("list_repos");
}

export async function updateRepoBaseBranch(
  repoId: string,
  baseBranch: string,
): Promise<RepoRecord> {
  const mock = getMock()?.updateRepoBaseBranch;
  if (mock) {
    return await mock(repoId, baseBranch);
  }
  if (isTauriRuntime()) {
    return await invoke<RepoRecord>("update_repo_base_branch", { repoId, baseBranch });
  }
  throw unavailable("update_repo_base_branch");
}

export async function getSettings(): Promise<UserSettings> {
  const mock = getMock()?.getSettings;
  if (mock) {
    return await mock();
  }
  if (isTauriRuntime()) {
    return await invoke<UserSettings>("get_settings");
  }
  throw unavailable("get_settings");
}

export async function updateSettings(settings: UserSettings): Promise<UserSettings> {
  const mock = getMock()?.updateSettings;
  if (mock) {
    return await mock(settings);
  }
  if (isTauriRuntime()) {
    return await invoke<UserSettings>("update_settings", { settings });
  }
  throw unavailable("update_settings");
}

export async function scanRepo(repoId: string): Promise<RepoScanResult> {
  const mock = getMock()?.scanRepo;
  if (mock) {
    return await mock(repoId);
  }
  if (isTauriRuntime()) {
    return await invoke<RepoScanResult>("scan_repo", { repoId });
  }
  throw unavailable("scan_repo");
}

export async function scanAllRepos(): Promise<RepoScanResult[]> {
  const mock = getMock()?.scanAllRepos;
  if (mock) {
    return await mock();
  }
  if (isTauriRuntime()) {
    return await invoke<RepoScanResult[]>("scan_all_repos");
  }
  throw unavailable("scan_all_repos");
}

export async function fetchRepo(repoId: string): Promise<RepoScanResult> {
  const mock = getMock()?.fetchRepo;
  if (mock) {
    return await mock(repoId);
  }
  if (isTauriRuntime()) {
    return await invoke<RepoScanResult>("fetch_repo", { repoId });
  }
  throw unavailable("fetch_repo");
}

export async function deleteBranches(
  repoId: string,
  requests: DeleteBranchRequest[],
): Promise<DeleteBranchesResult> {
  const mock = getMock()?.deleteBranches;
  if (mock) {
    return await mock(repoId, requests);
  }
  if (isTauriRuntime()) {
    return await invoke<DeleteBranchesResult>("delete_branches", { repoId, requests });
  }
  throw unavailable("delete_branches");
}

export async function restoreBranch(
  repoId: string,
  name: string,
  sha: string,
): Promise<RestoredBranch> {
  const mock = getMock()?.restoreBranch;
  if (mock) {
    return await mock(repoId, name, sha);
  }
  if (isTauriRuntime()) {
    return await invoke<RestoredBranch>("restore_branch", { repoId, name, sha });
  }
  throw unavailable("restore_branch");
}

export async function getGitTree(repoId: string, limit?: number): Promise<CommitNode[]> {
  const mock = getMock()?.getGitTree;
  if (mock) {
    return await mock(repoId, limit);
  }
  if (isTauriRuntime()) {
    return await invoke<CommitNode[]>("get_git_tree", { repoId, limit: limit ?? null });
  }
  throw unavailable("get_git_tree");
}

export async function getPrStatuses(repoId: string): Promise<PrStatusResponse> {
  const mock = getMock()?.getPrStatuses;
  if (mock) {
    return await mock(repoId);
  }
  if (isTauriRuntime()) {
    return await invoke<PrStatusResponse>("get_pr_statuses", { repoId });
  }
  throw unavailable("get_pr_statuses");
}

export async function discoverSessions(repoId: string): Promise<AiSession[]> {
  const mock = getMock()?.discoverSessions;
  if (mock) {
    return await mock(repoId);
  }
  if (isTauriRuntime()) {
    return await invoke<AiSession[]>("discover_sessions", { repoId });
  }
  throw unavailable("discover_sessions");
}

export async function getSessionPreview(
  provider: SessionProvider,
  sessionId: string,
  transcriptPath: string,
): Promise<SessionPreview> {
  const mock = getMock()?.getSessionPreview;
  if (mock) {
    return await mock(provider, sessionId, transcriptPath);
  }
  if (isTauriRuntime()) {
    return await invoke<SessionPreview>("get_session_preview", {
      provider,
      sessionId,
      transcriptPath,
    });
  }
  throw unavailable("get_session_preview");
}

export async function linkSession(
  repoId: string,
  branchName: string,
  provider: SessionProvider,
  sessionId: string,
  transcriptPath: string | null,
  worktreePath: string | null,
): Promise<BranchSessionLink> {
  const mock = getMock()?.linkSession;
  if (mock) {
    return await mock(repoId, branchName, provider, sessionId, transcriptPath, worktreePath);
  }
  if (isTauriRuntime()) {
    return await invoke<BranchSessionLink>("link_session", {
      repoId,
      branchName,
      provider,
      sessionId,
      transcriptPath,
      worktreePath,
    });
  }
  throw unavailable("link_session");
}

export async function unlinkSession(
  repoId: string,
  branchName: string,
  provider: SessionProvider,
  sessionId: string,
): Promise<void> {
  const mock = getMock()?.unlinkSession;
  if (mock) {
    await mock(repoId, branchName, provider, sessionId);
    return;
  }
  if (isTauriRuntime()) {
    await invoke<void>("unlink_session", { repoId, branchName, provider, sessionId });
    return;
  }
  throw unavailable("unlink_session");
}

export async function resumeSessionInTerminal(
  provider: SessionProvider,
  sessionId: string,
  cwd: string,
  terminal: string | null,
): Promise<void> {
  const mock = getMock()?.resumeSessionInTerminal;
  if (mock) {
    await mock(provider, sessionId, cwd, terminal);
    return;
  }
  if (isTauriRuntime()) {
    await invoke<void>("resume_session_in_terminal", { provider, sessionId, cwd, terminal });
    return;
  }
  throw unavailable("resume_session_in_terminal");
}

export async function onRepoUpdated(
  handler: (payload: RepoUpdatedPayload) => void,
): Promise<UnlistenFn> {
  const mock = getMock()?.onRepoUpdated;
  if (mock) {
    return mock(handler);
  }
  if (isTauriRuntime()) {
    return await listen<RepoUpdatedPayload>("repo-updated", (event) => {
      handler(event.payload);
    });
  }
  return () => {
    // No-op in standalone browser mode.
  };
}
