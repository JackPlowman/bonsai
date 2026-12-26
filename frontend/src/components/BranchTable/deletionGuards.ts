import type { BranchInfo } from "@/types/ipc";

/**
 * Mirrors Rust `check_deletion_guard` safety rules:
 * blocks base branch, currently checked-out branch, and any branch attached to a dirty worktree.
 */
export function getBranchDeletionBlockReason(branch: BranchInfo): string | null {
  if (branch.isBase) {
    return "Base branch cannot be deleted";
  }
  if (branch.isCurrent) {
    return "Currently checked-out branch cannot be deleted";
  }
  if (branch.worktreeDirty) {
    const fileLabel = branch.uncommittedCount === 1 ? "file" : "files";
    return `Dirty worktree (${branch.uncommittedCount} uncommitted ${fileLabel}) blocks deletion`;
  }
  return null;
}

/**
 * Unmerged active branches require explicit opt-in to `git branch -D`.
 */
export function requiresForceDelete(branch: BranchInfo): boolean {
  return branch.status === "active";
}
