import { useState } from "react";

import { AlertTriangle, FolderGit2, ShieldAlert, Trash2 } from "lucide-react";

import {
  getBranchDeletionBlockReason,
  requiresForceDelete,
} from "@/components/BranchTable/deletionGuards";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { BranchInfo, DeleteBranchRequest } from "@/types/ipc";

export interface DeleteBranchesDialogProps {
  open: boolean;
  branches: BranchInfo[];
  submitting?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (requests: DeleteBranchRequest[]) => Promise<void>;
}

export function DeleteBranchesDialog({
  open,
  branches,
  submitting = false,
  onOpenChange,
  onConfirm,
}: DeleteBranchesDialogProps) {
  const cleanWorktreeBranches = branches.filter(
    (branch) => branch.worktreePath !== null && !branch.worktreeDirty,
  );
  const blockedBranches = branches
    .map((branch) => ({ branch, reason: getBranchDeletionBlockReason(branch) }))
    .filter((item): item is { branch: BranchInfo; reason: string } => item.reason !== null);
  const needsForce = branches.some(requiresForceDelete);

  const [removeWorktrees, setRemoveWorktrees] = useState(true);
  const [confirmForce, setConfirmForce] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setRemoveWorktrees(true);
      setConfirmForce(false);
    }
    onOpenChange(nextOpen);
  };

  const canConfirm =
    branches.length > 0 &&
    blockedBranches.length === 0 &&
    (!needsForce || confirmForce) &&
    !submitting;

  const handleConfirm = async () => {
    if (!canConfirm) {
      return;
    }
    const requests: DeleteBranchRequest[] = branches.map((branch) => ({
      name: branch.name,
      force: requiresForceDelete(branch) && confirmForce,
      removeWorktree: removeWorktrees && branch.worktreePath !== null && !branch.worktreeDirty,
    }));
    await onConfirm(requests);
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Trash2 className="size-4 text-destructive" aria-hidden="true" />
            {branches.length === 1
              ? `Delete branch '${branches[0]?.name ?? ""}'?`
              : `Delete ${branches.length} selected branches?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            Each branch tip SHA is captured before deletion so you can restore it with a 1-click
            Undo toast.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <ul className="max-h-52 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-background/60 p-2.5">
          {branches.map((branch) => {
            const blockReason = getBranchDeletionBlockReason(branch);
            return (
              <li
                key={branch.name}
                className="flex items-start justify-between gap-2 rounded-md border border-border/60 bg-card px-2.5 py-2 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-medium text-foreground">{branch.name}</span>
                    <Badge
                      variant={
                        branch.status === "merged"
                          ? "clean"
                          : branch.status === "gone"
                            ? "destructive"
                            : "secondary"
                      }
                      className="px-1.5 py-0 text-[10px] leading-4 capitalize"
                    >
                      {branch.status}
                    </Badge>
                  </div>
                  {branch.worktreePath && !branch.worktreeDirty && (
                    <div className="flex items-center gap-1 font-mono text-[10px] text-worktree-clean">
                      <FolderGit2 className="size-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{branch.worktreePath}</span>
                    </div>
                  )}
                  {blockReason && (
                    <div className="flex items-center gap-1 text-[11px] text-worktree-dirty">
                      <ShieldAlert className="size-3 shrink-0" aria-hidden="true" />
                      <span>{blockReason}</span>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {blockedBranches.length > 0 && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-worktree-dirty/40 bg-worktree-dirty/10 p-3 text-xs text-worktree-dirty"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Deletion is blocked because one or more selected branches are protected (base branch,
              checked-out HEAD, or dirty worktree).
            </span>
          </div>
        )}

        {cleanWorktreeBranches.length > 0 && blockedBranches.length === 0 && (
          <label
            htmlFor="bonsai-remove-worktrees"
            className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background/50 p-3 text-xs"
          >
            <Checkbox
              id="bonsai-remove-worktrees"
              checked={removeWorktrees}
              onCheckedChange={(value) => {
                setRemoveWorktrees(Boolean(value));
              }}
              aria-label="Remove clean linked worktrees"
            />
            <span className="space-y-0.5">
              <span className="block font-medium text-foreground">
                Remove {cleanWorktreeBranches.length} clean linked{" "}
                {cleanWorktreeBranches.length === 1 ? "worktree" : "worktrees"}
              </span>
              <span className="block text-muted-foreground">
                Runs <code>git worktree remove</code> safely alongside branch deletion.
              </span>
            </span>
          </label>
        )}

        {needsForce && blockedBranches.length === 0 && (
          <label
            htmlFor="bonsai-confirm-force-delete"
            className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs"
          >
            <Checkbox
              id="bonsai-confirm-force-delete"
              checked={confirmForce}
              onCheckedChange={(value) => {
                setConfirmForce(Boolean(value));
              }}
              aria-label="Force delete unmerged branches"
            />
            <span className="space-y-0.5">
              <span className="block font-medium text-destructive">
                Force delete unmerged branch(es) with <code>git branch -D</code>
              </span>
              <span className="block text-muted-foreground">
                Active branches may contain commits not yet merged into your base branch.
              </span>
            </span>
          </label>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline" size="sm" disabled={submitting}>
              Cancel
            </Button>
          </AlertDialogCancel>
          <Button
            variant="destructive"
            size="sm"
            disabled={!canConfirm}
            onClick={() => {
              void handleConfirm();
            }}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            {needsForce && confirmForce ? "Force Delete (-D)" : "Delete (-d)"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
