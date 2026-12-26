import { useCallback, useMemo, useState } from "react";

import {
  CloudDownload,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  Sprout,
} from "lucide-react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { toast, Toaster } from "sonner";

import { BranchTable } from "@/components/BranchTable/BranchTable";
import { CommandPalette } from "@/components/CommandPalette/CommandPalette";
import { GitTree } from "@/components/GitTree/GitTree";
import { RepoSidebar } from "@/components/RepoSidebar/RepoSidebar";
import { SessionBadge } from "@/components/SessionBadge/SessionBadge";
import { SessionLinkPicker } from "@/components/SessionBadge/SessionLinkPicker";
import { SettingsDialog } from "@/components/Settings/SettingsDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBonsaiStore } from "@/store/useBonsaiStore";
import type { BranchInfo } from "@/types/ipc";

export function App() {
  const store = useBonsaiStore();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const selectedRepo = store.repos.find((r) => r.id === store.selectedRepoId) ?? null;
  const selectedScan = selectedRepo ? (store.scansByRepoId[selectedRepo.id] ?? null) : null;
  const selectedPrs = selectedRepo
    ? (store.prStatusesByRepoId[selectedRepo.id]?.pullRequests ?? [])
    : [];
  const selectedCommits = selectedRepo ? (store.gitTreesByRepoId[selectedRepo.id] ?? []) : [];
  const { linkBranchSession, resumeSession, unlinkBranchSession } = store;
  const selectedSessions = useMemo(
    () => (selectedRepo ? (store.sessionsByRepoId[selectedRepo.id] ?? []) : []),
    [selectedRepo, store.sessionsByRepoId],
  );

  const renderBranchSessions = useCallback(
    (branch: BranchInfo) => {
      if (!selectedRepo) {
        return null;
      }
      const matched = selectedSessions.filter((s) => s.matchedBranch === branch.name);
      return (
        <div className="flex flex-wrap items-center gap-1">
          {matched.map((session) => (
            <SessionBadge
              key={`${session.provider}:${session.sessionId}`}
              session={session}
              cwd={branch.worktreePath ?? selectedRepo.path}
              onResume={resumeSession}
              onUnlink={async (item) => {
                await unlinkBranchSession(selectedRepo.id, branch.name, item);
              }}
            />
          ))}
          <SessionLinkPicker
            branchName={branch.name}
            sessions={selectedSessions}
            onLink={async (branchName, session) => {
              await linkBranchSession(selectedRepo.id, branchName, session);
            }}
          />
        </div>
      );
    },
    [selectedRepo, selectedSessions, linkBranchSession, resumeSession, unlinkBranchSession],
  );

  const renderTreeSessions = useCallback(
    (branchName: string) => {
      if (!selectedRepo) {
        return null;
      }
      const matched = selectedSessions.filter((s) => s.matchedBranch === branchName);
      if (matched.length === 0) {
        return null;
      }
      return (
        <div className="flex shrink-0 items-center gap-1">
          {matched.map((session) => (
            <SessionBadge
              key={`tree-${session.provider}:${session.sessionId}`}
              session={session}
              cwd={selectedRepo.path}
              compact
              onResume={resumeSession}
              onUnlink={async (item) => {
                await unlinkBranchSession(selectedRepo.id, branchName, item);
              }}
            />
          ))}
        </div>
      );
    },
    [selectedRepo, selectedSessions, resumeSession, unlinkBranchSession],
  );

  return (
    <TooltipProvider>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
        <Group orientation="horizontal" className="h-full w-full">
          <Panel defaultSize="22%" minSize="16%" maxSize="36%">
            <RepoSidebar
              repos={store.repos}
              selectedRepoId={store.selectedRepoId}
              scansByRepoId={store.scansByRepoId}
              refreshingRepoId={store.refreshingRepoId}
              onSelectRepo={store.selectRepo}
              onAddRepo={() => {
                void store.addRepoFromPicker();
              }}
              onRefreshRepo={(repoId) => {
                void store.refreshRepo(repoId);
              }}
              onRemoveRepo={(repoId) => {
                void store.removeRepoById(repoId);
              }}
            />
          </Panel>

          <Separator className="w-px bg-border transition-colors hover:bg-primary/60 data-[resize-handle-active]:bg-primary" />

          <Panel defaultSize="78%" minSize="50%">
            <div className="flex h-full flex-col overflow-hidden">
              <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border bg-card/40 px-4 py-2.5">
                {selectedRepo ? (
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h1 className="truncate text-base font-semibold tracking-tight">
                          {selectedRepo.name}
                        </h1>
                        <Badge variant="secondary" className="font-mono text-[11px]">
                          <GitBranch className="size-3" aria-hidden="true" />
                          {selectedRepo.baseBranch}
                        </Badge>
                      </div>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {selectedRepo.path}
                      </p>
                    </div>
                  </div>
                ) : (
                  <h1 className="text-base font-semibold tracking-tight">Bonsai</h1>
                )}

                <div className="flex shrink-0 items-center gap-2">
                  {selectedRepo && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={store.refreshingRepoId === selectedRepo.id}
                        onClick={() => {
                          void store.refreshRepo(selectedRepo.id);
                        }}
                      >
                        <RefreshCw
                          className={
                            store.refreshingRepoId === selectedRepo.id ? "animate-spin" : undefined
                          }
                          aria-hidden="true"
                        />
                        Refresh
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={store.fetchingRepoId === selectedRepo.id}
                        onClick={() => {
                          void store.fetchRepoPrune(selectedRepo.id);
                        }}
                        title="Manually run git fetch --prune"
                      >
                        <CloudDownload
                          className={
                            store.fetchingRepoId === selectedRepo.id ? "animate-pulse" : undefined
                          }
                          aria-hidden="true"
                        />
                        Fetch
                      </Button>
                    </>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Command palette"
                    onClick={() => {
                      setPaletteOpen(true);
                    }}
                  >
                    <Search className="size-3.5" aria-hidden="true" />
                    <span className="font-mono text-[11px] text-muted-foreground">Ctrl+K</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label="Settings"
                    onClick={() => {
                      setSettingsOpen(true);
                    }}
                  >
                    <Settings className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </header>

              {store.error && (
                <div
                  role="alert"
                  className="border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive"
                >
                  {store.error}
                </div>
              )}

              {store.loading ? (
                <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Loading repositories...
                </div>
              ) : !selectedRepo ? (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                  <div className="mb-3 flex size-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-primary">
                    <Sprout className="size-6" aria-hidden="true" />
                  </div>
                  <h2 className="text-lg font-semibold">Welcome to Bonsai</h2>
                  <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                    Add a local Git repository to inspect branches, worktrees, commit history, and
                    linked AI sessions.
                  </p>
                  <Button
                    className="mt-4"
                    onClick={() => {
                      void store.addRepoFromPicker();
                    }}
                  >
                    Add Repository
                  </Button>
                </div>
              ) : (
                <Group orientation="vertical" className="flex-1 overflow-hidden">
                  <Panel defaultSize="60%" minSize="25%">
                    <section
                      aria-label="Branches workspace"
                      className="flex h-full flex-col overflow-hidden p-4"
                    >
                      <div className="mb-2 flex shrink-0 items-center justify-between">
                        <h2 className="text-sm font-semibold">Branches</h2>
                        <span className="text-xs text-muted-foreground">
                          {selectedScan
                            ? `${selectedScan.branches.length} local branches`
                            : "Scanning..."}
                        </span>
                      </div>
                      <div className="min-h-0 flex-1">
                        <BranchTable
                          branches={selectedScan?.branches ?? []}
                          prStatuses={selectedPrs}
                          showPrBadges={store.settings.showPrBadges}
                          selectedBranchName={store.selectedBranchName}
                          onSelectBranch={store.selectBranch}
                          onDeleteBranches={async (requests) => {
                            await store.deleteBranchesWithUndo(selectedRepo.id, requests);
                          }}
                          renderSessions={renderBranchSessions}
                        />
                      </div>
                    </section>
                  </Panel>

                  <Separator className="h-px bg-border transition-colors hover:bg-primary/60 data-[resize-handle-active]:bg-primary" />

                  <Panel defaultSize="40%" minSize="20%">
                    <section
                      aria-label="Active Git tree"
                      className="flex h-full flex-col overflow-hidden p-4"
                    >
                      <div className="mb-2 flex shrink-0 items-center justify-between">
                        <h2 className="text-sm font-semibold">Git Tree</h2>
                        <span className="text-xs text-muted-foreground">
                          {selectedCommits.length} commits
                        </span>
                      </div>
                      <div className="min-h-0 flex-1">
                        <GitTree
                          commits={selectedCommits}
                          branches={selectedScan?.branches ?? []}
                          prStatuses={selectedPrs}
                          showPrBadges={store.settings.showPrBadges}
                          selectedBranchName={store.selectedBranchName}
                          onSelectBranch={store.selectBranch}
                          renderBranchAddon={renderTreeSessions}
                        />
                      </div>
                    </section>
                  </Panel>
                </Group>
              )}
            </div>
          </Panel>
        </Group>

        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          repos={store.repos}
          branches={selectedScan?.branches ?? []}
          sessions={selectedSessions}
          onSelectRepo={store.selectRepo}
          onSelectBranch={store.selectBranch}
          onSelectSession={(session) => {
            if (session.matchedBranch) {
              store.selectBranch(session.matchedBranch);
            } else if (selectedRepo && !session.isExpired) {
              void store.resumeSession(session, session.projectPath ?? selectedRepo.path);
            }
          }}
        />

        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          settings={store.settings}
          selectedRepo={selectedRepo}
          onSaveSettings={async (next) => {
            await store.saveSettings(next);
            toast.success("Settings saved");
          }}
          onSaveBaseBranch={async (repoId, baseBranch) => {
            await store.setBaseBranch(repoId, baseBranch);
            toast.success(`Base branch updated to '${baseBranch}'`);
          }}
        />

        <Toaster theme="dark" position="bottom-right" />
      </div>
    </TooltipProvider>
  );
}
