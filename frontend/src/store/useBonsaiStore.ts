import { useCallback, useEffect, useState } from "react";

import { toast } from "sonner";

import {
  addRepo,
  deleteBranches,
  discoverSessions,
  fetchRepo,
  getGitTree,
  getPrStatuses,
  getSettings,
  linkSession,
  listRepos,
  onRepoUpdated,
  pickRepoFolder,
  removeRepo,
  restoreBranch,
  resumeSessionInTerminal,
  scanRepo,
  unlinkSession,
  updateRepoBaseBranch,
  updateSettings,
} from "@/api/client";
import type {
  AiSession,
  CommitNode,
  DeleteBranchRequest,
  PrStatusResponse,
  RepoRecord,
  RepoScanResult,
  UserSettings,
} from "@/types/ipc";

const DEFAULT_SETTINGS: UserSettings = {
  staleThresholdDays: 30,
  preferredTerminal: "wt.exe",
  showPrBadges: false,
};

export interface BonsaiStore {
  repos: RepoRecord[];
  selectedRepoId: string | null;
  selectedBranchName: string | null;
  scansByRepoId: Record<string, RepoScanResult>;
  prStatusesByRepoId: Record<string, PrStatusResponse>;
  gitTreesByRepoId: Record<string, CommitNode[]>;
  sessionsByRepoId: Record<string, AiSession[]>;
  settings: UserSettings;
  loading: boolean;
  refreshingRepoId: string | null;
  fetchingRepoId: string | null;
  error: string | null;
  selectRepo: (repoId: string) => void;
  selectBranch: (branchName: string | null) => void;
  addRepoFromPicker: () => Promise<RepoRecord | null>;
  removeRepoById: (repoId: string) => Promise<void>;
  refreshRepo: (repoId: string) => Promise<void>;
  fetchRepoPrune: (repoId: string) => Promise<void>;
  setBaseBranch: (repoId: string, baseBranch: string) => Promise<void>;
  saveSettings: (next: UserSettings) => Promise<void>;
  deleteBranchesWithUndo: (repoId: string, requests: DeleteBranchRequest[]) => Promise<void>;
  linkBranchSession: (repoId: string, branchName: string, session: AiSession) => Promise<void>;
  unlinkBranchSession: (repoId: string, branchName: string, session: AiSession) => Promise<void>;
  resumeSession: (session: AiSession, cwd: string) => Promise<void>;
}

async function loadRepoBundle(repoId: string): Promise<{
  scan: RepoScanResult | null;
  prs: PrStatusResponse | null;
  commits: CommitNode[] | null;
  sessions: AiSession[] | null;
}> {
  const [scanRes, prsRes, treeRes, sessionsRes] = await Promise.allSettled([
    scanRepo(repoId),
    getPrStatuses(repoId),
    getGitTree(repoId),
    discoverSessions(repoId),
  ]);

  return {
    scan: scanRes.status === "fulfilled" ? scanRes.value : null,
    prs: prsRes.status === "fulfilled" ? prsRes.value : null,
    commits: treeRes.status === "fulfilled" ? treeRes.value : null,
    sessions: sessionsRes.status === "fulfilled" ? sessionsRes.value : null,
  };
}

export function useBonsaiStore(): BonsaiStore {
  const [repos, setRepos] = useState<RepoRecord[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(null);
  const [selectedBranchName, setSelectedBranchName] = useState<string | null>(null);
  const [scansByRepoId, setScansByRepoId] = useState<Record<string, RepoScanResult>>({});
  const [prStatusesByRepoId, setPrStatusesByRepoId] = useState<Record<string, PrStatusResponse>>(
    {},
  );
  const [gitTreesByRepoId, setGitTreesByRepoId] = useState<Record<string, CommitNode[]>>({});
  const [sessionsByRepoId, setSessionsByRepoId] = useState<Record<string, AiSession[]>>({});
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshingRepoId, setRefreshingRepoId] = useState<string | null>(null);
  const [fetchingRepoId, setFetchingRepoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applyBundle = useCallback(
    (
      repoId: string,
      bundle: {
        scan: RepoScanResult | null;
        prs: PrStatusResponse | null;
        commits: CommitNode[] | null;
        sessions: AiSession[] | null;
      },
    ) => {
      if (bundle.scan) {
        const scan = bundle.scan;
        setScansByRepoId((prev) => ({ ...prev, [repoId]: scan }));
      }
      if (bundle.prs) {
        const prs = bundle.prs;
        setPrStatusesByRepoId((prev) => ({ ...prev, [repoId]: prs }));
      }
      if (bundle.commits) {
        const commits = bundle.commits;
        setGitTreesByRepoId((prev) => ({ ...prev, [repoId]: commits }));
      }
      if (bundle.sessions) {
        const sessions = bundle.sessions;
        setSessionsByRepoId((prev) => ({ ...prev, [repoId]: sessions }));
      }
    },
    [],
  );

  const refreshRepo = useCallback(
    async (repoId: string) => {
      setRefreshingRepoId(repoId);
      setError(null);
      try {
        const bundle = await loadRepoBundle(repoId);
        applyBundle(repoId, bundle);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to refresh repository.");
      } finally {
        setRefreshingRepoId(null);
      }
    },
    [applyBundle],
  );

  const fetchRepoPrune = useCallback(
    async (repoId: string) => {
      setFetchingRepoId(repoId);
      setError(null);
      try {
        const scan = await fetchRepo(repoId);
        setScansByRepoId((prev) => ({ ...prev, [repoId]: scan }));
        const bundle = await loadRepoBundle(repoId);
        applyBundle(repoId, bundle);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch repository.");
      } finally {
        setFetchingRepoId(null);
      }
    },
    [applyBundle],
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const [repoList, loadedSettings] = await Promise.all([
          listRepos(),
          getSettings().catch(() => DEFAULT_SETTINGS),
        ]);
        if (cancelled) {
          return;
        }
        setRepos(repoList);
        setSettings(loadedSettings);
        const first = repoList[0];
        if (first) {
          setSelectedRepoId(first.id);
        }
        await Promise.all(
          repoList.map(async (repo) => {
            const bundle = await loadRepoBundle(repo.id);
            if (!cancelled) {
              applyBundle(repo.id, bundle);
            }
          }),
        );
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load repositories.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyBundle]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void onRepoUpdated((payload) => {
      if (!cancelled) {
        void loadRepoBundle(payload.repoId).then((bundle) => {
          if (!cancelled) {
            applyBundle(payload.repoId, bundle);
          }
        });
      }
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [applyBundle]);

  const selectRepo = useCallback((repoId: string) => {
    setSelectedRepoId(repoId);
    setSelectedBranchName(null);
  }, []);

  const addRepoFromPicker = useCallback(async (): Promise<RepoRecord | null> => {
    setError(null);
    try {
      const folder = await pickRepoFolder();
      if (!folder) {
        return null;
      }
      const added = await addRepo(folder);
      setRepos((prev) => {
        if (prev.some((r) => r.id === added.id)) {
          return prev;
        }
        return [...prev, added].sort((a, b) => a.name.localeCompare(b.name));
      });
      setSelectedRepoId(added.id);
      setSelectedBranchName(null);
      const bundle = await loadRepoBundle(added.id);
      applyBundle(added.id, bundle);
      return added;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add repository.");
      return null;
    }
  }, [applyBundle]);

  const removeRepoById = useCallback(
    async (repoId: string): Promise<void> => {
      setError(null);
      try {
        await removeRepo(repoId);
        const remaining = repos.filter((r) => r.id !== repoId);
        setRepos(remaining);
        setSelectedRepoId((current) => (current === repoId ? (remaining[0]?.id ?? null) : current));
        setScansByRepoId((prev) => {
          const next = { ...prev };
          delete next[repoId];
          return next;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to remove repository.");
      }
    },
    [repos],
  );

  const setBaseBranch = useCallback(
    async (repoId: string, baseBranch: string): Promise<void> => {
      setError(null);
      const updated = await updateRepoBaseBranch(repoId, baseBranch);
      setRepos((prev) => prev.map((r) => (r.id === repoId ? updated : r)));
      await refreshRepo(repoId);
    },
    [refreshRepo],
  );

  const saveSettings = useCallback(async (next: UserSettings): Promise<void> => {
    setError(null);
    const saved = await updateSettings(next);
    setSettings(saved);
  }, []);

  const deleteBranchesWithUndo = useCallback(
    async (repoId: string, requests: DeleteBranchRequest[]): Promise<void> => {
      setError(null);
      try {
        const result = await deleteBranches(repoId, requests);
        for (const outcome of result.outcomes) {
          if (outcome.deleted && outcome.tipSha) {
            const tipSha = outcome.tipSha;
            const branchName = outcome.name;
            toast.success(`Deleted branch '${branchName}'`, {
              description: outcome.removedWorktree
                ? `Removed clean worktree ${outcome.removedWorktree}`
                : `Tip SHA ${tipSha.slice(0, 7)} captured`,
              action: {
                label: "Undo",
                onClick: () => {
                  void restoreBranch(repoId, branchName, tipSha)
                    .then(async () => {
                      toast.success(`Restored branch '${branchName}'`);
                      await refreshRepo(repoId);
                    })
                    .catch((err: unknown) => {
                      toast.error(
                        err instanceof Error ? err.message : `Failed to restore '${branchName}'.`,
                      );
                    });
                },
              },
            });
          } else if (!outcome.deleted) {
            toast.error(`Blocked deleting '${outcome.name}'`, {
              description: outcome.error ?? "Safety guard prevented deletion.",
            });
          }
        }
        await refreshRepo(repoId);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to delete branches.";
        setError(message);
        toast.error(message);
      }
    },
    [refreshRepo],
  );

  const linkBranchSession = useCallback(
    async (repoId: string, branchName: string, session: AiSession): Promise<void> => {
      try {
        await linkSession(
          repoId,
          branchName,
          session.provider,
          session.sessionId,
          session.transcriptPath,
          session.projectPath,
        );
        toast.success(`Linked session to '${branchName}'`);
        await refreshRepo(repoId);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to link session.");
      }
    },
    [refreshRepo],
  );

  const unlinkBranchSession = useCallback(
    async (repoId: string, branchName: string, session: AiSession): Promise<void> => {
      try {
        await unlinkSession(repoId, branchName, session.provider, session.sessionId);
        toast.success(`Unlinked session from '${branchName}'`);
        await refreshRepo(repoId);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to unlink session.");
      }
    },
    [refreshRepo],
  );

  const resumeSession = useCallback(
    async (session: AiSession, cwd: string): Promise<void> => {
      try {
        await resumeSessionInTerminal(
          session.provider,
          session.sessionId,
          cwd,
          settings.preferredTerminal,
        );
        toast.success(`Resuming ${session.provider} session in ${settings.preferredTerminal}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to launch terminal.");
      }
    },
    [settings.preferredTerminal],
  );

  return {
    repos,
    selectedRepoId,
    selectedBranchName,
    scansByRepoId,
    prStatusesByRepoId,
    gitTreesByRepoId,
    sessionsByRepoId,
    settings,
    loading,
    refreshingRepoId,
    fetchingRepoId,
    error,
    selectRepo,
    selectBranch: setSelectedBranchName,
    addRepoFromPicker,
    removeRepoById,
    refreshRepo,
    fetchRepoPrune,
    setBaseBranch,
    saveSettings,
    deleteBranchesWithUndo,
    linkBranchSession,
    unlinkBranchSession,
    resumeSession,
  };
}
