import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DeleteBranchesDialog } from "@/components/BranchTable/DeleteBranchesDialog";
import {
  getBranchDeletionBlockReason,
  requiresForceDelete,
} from "@/components/BranchTable/deletionGuards";
import { mockScans } from "@/test/mockFixtures";
import type { BranchInfo } from "@/types/ipc";

const branches = mockScans["repo-bonsai"]?.branches ?? [];

function requireBranch(name: string): BranchInfo {
  const found = branches.find((b) => b.name === name);
  if (!found) {
    throw new Error(`Missing fixture branch ${name}`);
  }
  return found;
}

describe("deletionGuards", () => {
  it("blocks base, current, and dirty worktree branches", () => {
    expect(getBranchDeletionBlockReason(requireBranch("main"))).toMatch(/Base branch/i);
    expect(getBranchDeletionBlockReason(requireBranch("feat/session-badge"))).toMatch(
      /Dirty worktree/i,
    );
    expect(getBranchDeletionBlockReason(requireBranch("chore/setup-oxc"))).toBeNull();
    expect(requiresForceDelete(requireBranch("feat/git-tree"))).toBe(true);
    expect(requiresForceDelete(requireBranch("chore/setup-oxc"))).toBe(false);
  });
});

describe("DeleteBranchesDialog", () => {
  it("defaults to safe -d deletion for merged and gone branches", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <DeleteBranchesDialog
        open
        branches={[requireBranch("chore/setup-oxc"), requireBranch("fix/windows-verbatim-path")]}
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete (-d)" }));
    expect(onConfirm).toHaveBeenCalledWith([
      { name: "chore/setup-oxc", force: false, removeWorktree: false },
      { name: "fix/windows-verbatim-path", force: false, removeWorktree: false },
    ]);
  });

  it("requires explicit -D opt-in for active unmerged branches and allows clean worktree removal", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <DeleteBranchesDialog
        open
        branches={[requireBranch("feat/git-tree")]}
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    const confirmBtn = screen.getByRole("button", { name: "Delete (-d)" });
    expect(confirmBtn).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: "Force delete unmerged branches" }));
    const forceBtn = screen.getByRole("button", { name: "Force Delete (-D)" });
    expect(forceBtn).toBeEnabled();

    await user.click(forceBtn);
    expect(onConfirm).toHaveBeenCalledWith([
      { name: "feat/git-tree", force: true, removeWorktree: true },
    ]);
  });

  it("hard-blocks deletion when a dirty worktree branch is included", () => {
    render(
      <DeleteBranchesDialog
        open
        branches={[requireBranch("feat/session-badge")]}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/protected/i);
    expect(screen.getByRole("button", { name: "Delete (-d)" })).toBeDisabled();
  });
});
