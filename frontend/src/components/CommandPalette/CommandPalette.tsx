import { useEffect } from "react";

import { Command } from "cmdk";
import { FolderGit2, GitBranch, Search, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { AiSession, BranchInfo, RepoRecord } from "@/types/ipc";

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repos: RepoRecord[];
  branches: BranchInfo[];
  sessions: AiSession[];
  onSelectRepo: (repoId: string) => void;
  onSelectBranch: (branchName: string) => void;
  onSelectSession: (session: AiSession) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  repos,
  branches,
  sessions,
  onSelectRepo,
  onSelectBranch,
  onSelectSession,
}: CommandPaletteProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showClose={false} className="overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Command Palette</DialogTitle>
        <DialogDescription className="sr-only">
          Jump to any repository, branch, or indexed AI session.
        </DialogDescription>
        <Command className="flex flex-col bg-card text-foreground">
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Command.Input
              placeholder="Search repositories, branches, or AI sessions..."
              className="flex h-11 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>

          <Command.List className="max-h-80 overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-xs text-muted-foreground">
              No matching repositories, branches, or sessions.
            </Command.Empty>

            {repos.length > 0 && (
              <Command.Group
                heading="Repositories"
                className="mb-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:uppercase"
              >
                {repos.map((repo) => (
                  <Command.Item
                    key={repo.id}
                    value={`repo ${repo.name} ${repo.path}`}
                    onSelect={() => {
                      onSelectRepo(repo.id);
                      onOpenChange(false);
                    }}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-2 text-xs data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FolderGit2 className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span className="truncate font-medium">{repo.name}</span>
                    </span>
                    <span className="truncate font-mono text-[10px] text-muted-foreground">
                      {repo.baseBranch}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {branches.length > 0 && (
              <Command.Group
                heading="Branches"
                className="mb-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:uppercase"
              >
                {branches.map((branch) => (
                  <Command.Item
                    key={branch.name}
                    value={`branch ${branch.name} ${branch.status} ${branch.lastCommitSubject}`}
                    onSelect={() => {
                      onSelectBranch(branch.name);
                      onOpenChange(false);
                    }}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-2 text-xs data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <GitBranch
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="truncate font-mono font-medium">{branch.name}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {branch.worktreeDirty && (
                        <Badge variant="dirty" className="px-1.5 py-0 text-[10px] leading-4">
                          Dirty
                        </Badge>
                      )}
                      <Badge
                        variant="secondary"
                        className="px-1.5 py-0 text-[10px] leading-4 capitalize"
                      >
                        {branch.status}
                      </Badge>
                    </div>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {sessions.length > 0 && (
              <Command.Group
                heading="AI Sessions"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:uppercase"
              >
                {sessions.map((session) => (
                  <Command.Item
                    key={`${session.provider}:${session.sessionId}`}
                    value={`session ${session.provider} ${session.title} ${session.firstPrompt ?? ""} ${session.matchedBranch ?? ""}`}
                    onSelect={() => {
                      onSelectSession(session);
                      onOpenChange(false);
                    }}
                    className="flex cursor-pointer items-start justify-between gap-2 rounded-md px-2 py-2 text-xs data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      <Sparkles
                        className="mt-0.5 size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{session.title}</div>
                        {session.firstPrompt && (
                          <div className="truncate text-[10px] text-muted-foreground">
                            {session.firstPrompt}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {session.isLive && (
                        <Badge variant="default" className="px-1.5 py-0 text-[10px] leading-4">
                          Live
                        </Badge>
                      )}
                      {session.isExpired && (
                        <Badge variant="destructive" className="px-1.5 py-0 text-[10px] leading-4">
                          Expired
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className="px-1.5 py-0 text-[10px] leading-4 capitalize"
                      >
                        {session.provider}
                      </Badge>
                    </div>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
