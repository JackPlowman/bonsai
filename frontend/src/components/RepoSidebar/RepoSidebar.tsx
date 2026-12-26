import { FolderGit2, Plus, RefreshCw, Sprout, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { RepoRecord, RepoScanResult } from "@/types/ipc";

export interface RepoSidebarProps {
  repos: RepoRecord[];
  selectedRepoId: string | null;
  scansByRepoId: Record<string, RepoScanResult>;
  refreshingRepoId: string | null;
  onSelectRepo: (repoId: string) => void;
  onAddRepo: () => void;
  onRefreshRepo: (repoId: string) => void;
  onRemoveRepo: (repoId: string) => void;
}

export function RepoSidebar({
  repos,
  selectedRepoId,
  scansByRepoId,
  refreshingRepoId,
  onSelectRepo,
  onAddRepo,
  onRefreshRepo,
  onRemoveRepo,
}: RepoSidebarProps) {
  return (
    <aside
      aria-label="Tracked repositories"
      className="flex h-full flex-col border-r border-border bg-card/60"
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-3">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg border border-primary/30 bg-primary/15 text-primary">
            <Sprout className="size-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-semibold tracking-tight">Bonsai</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={onAddRepo}
          aria-label="Add Repository"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Add
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <div className="mb-1.5 px-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          Repositories
        </div>

        {repos.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-4 text-center">
            <FolderGit2 className="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
            <p className="text-xs text-muted-foreground">No repositories tracked yet.</p>
            <Button variant="secondary" size="sm" className="mt-3 h-7 text-xs" onClick={onAddRepo}>
              <Plus className="size-3.5" aria-hidden="true" />
              Add Repository
            </Button>
          </div>
        ) : (
          <ul className="space-y-1">
            {repos.map((repo) => {
              const isSelected = repo.id === selectedRepoId;
              const isRefreshing = refreshingRepoId === repo.id;
              const scan = scansByRepoId[repo.id];
              const cleanableCount = scan
                ? scan.branches.filter(
                    (b) =>
                      !b.isBase &&
                      !b.isCurrent &&
                      !b.worktreeDirty &&
                      (b.status === "merged" || b.status === "gone"),
                  ).length
                : 0;

              return (
                <li
                  key={repo.id}
                  className={cn(
                    "group flex items-center gap-1 rounded-lg px-1.5 py-1 transition-colors",
                    isSelected
                      ? "bg-primary/15 text-foreground ring-1 ring-primary/30"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                  )}
                >
                  <button
                    type="button"
                    title={repo.path}
                    onClick={() => {
                      onSelectRepo(repo.id);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    aria-current={isSelected ? "true" : undefined}
                  >
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-md border",
                        isSelected
                          ? "border-primary/40 bg-primary/20 text-primary"
                          : "border-border bg-background/70 text-muted-foreground",
                      )}
                    >
                      <FolderGit2 className="size-3.5" aria-hidden="true" />
                    </span>
                    <span className="truncate text-sm font-medium">{repo.name}</span>
                  </button>

                  {cleanableCount > 0 && (
                    <Badge
                      variant="clean"
                      className="shrink-0 px-1.5 py-0 text-[10px] leading-4"
                      title={`${cleanableCount} cleanable branch${cleanableCount === 1 ? "" : "es"}`}
                    >
                      {cleanableCount}
                    </Badge>
                  )}

                  <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      aria-label={`Refresh ${repo.name}`}
                      onClick={() => {
                        onRefreshRepo(repo.id);
                      }}
                    >
                      <RefreshCw
                        className={cn("size-3", isRefreshing && "animate-spin")}
                        aria-hidden="true"
                      />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-6 hover:text-destructive"
                      aria-label={`Remove ${repo.name}`}
                      onClick={() => {
                        onRemoveRepo(repo.id);
                      }}
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
