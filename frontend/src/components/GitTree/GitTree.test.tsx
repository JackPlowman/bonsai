import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GitTree } from "@/components/GitTree/GitTree";
import { TooltipProvider } from "@/components/ui/tooltip";
import { mockCommits, mockPrStatuses, mockScans } from "@/test/mockFixtures";

describe("GitTree", () => {
  it("renders SVG graph nodes, ref/worktree/PR pills, and syncs branch selection", async () => {
    const user = userEvent.setup();
    const onSelectBranch = vi.fn();

    render(
      <TooltipProvider>
        <GitTree
          commits={mockCommits["repo-bonsai"] ?? []}
          branches={mockScans["repo-bonsai"]?.branches ?? []}
          prStatuses={mockPrStatuses["repo-bonsai"]?.pullRequests ?? []}
          showPrBadges
          selectedBranchName="feat/git-tree"
          onSelectBranch={onSelectBranch}
        />
      </TooltipProvider>,
    );

    expect(screen.getByText("Render SVG Bezier lanes in GitTree")).toBeInTheDocument();
    expect(screen.getByText("v0.1.0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /#145 Approved/ })).toBeInTheDocument();
    expect(screen.getByText(/Worktree \(3\)/)).toBeInTheDocument();

    const selectedRow = screen.getByText("Render SVG Bezier lanes in GitTree").closest("li");
    expect(selectedRow).toHaveAttribute("data-selected", "true");

    await user.click(screen.getByText("Add repository and session file watcher"));
    expect(onSelectBranch).toHaveBeenCalledWith("main");
  });
});
