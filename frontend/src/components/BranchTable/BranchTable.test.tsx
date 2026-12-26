import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { BranchTable } from "@/components/BranchTable/BranchTable";
import { TooltipProvider } from "@/components/ui/tooltip";
import { mockPrStatuses, mockScans } from "@/test/mockFixtures";

const bonsaiBranches = mockScans["repo-bonsai"]?.branches ?? [];
const bonsaiPrs = mockPrStatuses["repo-bonsai"]?.pullRequests ?? [];

function renderBranchTable(onSelectBranch = vi.fn()) {
  return render(
    <TooltipProvider>
      <BranchTable
        branches={bonsaiBranches}
        prStatuses={bonsaiPrs}
        showPrBadges
        selectedBranchName={null}
        onSelectBranch={onSelectBranch}
      />
    </TooltipProvider>,
  );
}

describe("BranchTable", () => {
  it("filters branches via Active, Merged, Gone, Stale tabs and search input", async () => {
    const user = userEvent.setup();
    renderBranchTable();

    expect(screen.getByText("feat/git-tree")).toBeInTheDocument();
    expect(screen.getByText("chore/setup-oxc")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Merged/ }));
    expect(screen.getByText("chore/setup-oxc")).toBeInTheDocument();
    expect(screen.getByText("exp/old-layout")).toBeInTheDocument();
    expect(screen.queryByText("feat/git-tree")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Gone/ }));
    expect(screen.getByText("fix/windows-verbatim-path")).toBeInTheDocument();
    expect(screen.queryByText("chore/setup-oxc")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Stale/ }));
    expect(screen.getByText("exp/old-layout")).toBeInTheDocument();
    expect(screen.queryByText("fix/windows-verbatim-path")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /All/ }));
    await user.type(screen.getByLabelText("Filter branches"), "verbatim");
    expect(screen.getByText("fix/windows-verbatim-path")).toBeInTheDocument();
    expect(screen.queryByText("feat/git-tree")).not.toBeInTheDocument();
  });

  it("renders clean and dirty worktree badges and clickable PR status pills", () => {
    renderBranchTable();

    const cleanRow = screen.getByText("feat/git-tree").closest("tr");
    if (!cleanRow) {
      throw new Error("Expected row for feat/git-tree");
    }
    expect(within(cleanRow).getByText("Worktree")).toHaveAttribute("data-worktree-state", "clean");
    expect(within(cleanRow).getByRole("link", { name: /#145 Approved/ })).toHaveAttribute(
      "href",
      "https://github.com/JackPlowman/bonsai/pull/145",
    );

    const dirtyRow = screen.getByText("feat/session-badge").closest("tr");
    if (!dirtyRow) {
      throw new Error("Expected row for feat/session-badge");
    }
    expect(within(dirtyRow).getByText(/Worktree \(3\)/)).toHaveAttribute(
      "data-worktree-state",
      "dirty",
    );
    expect(within(dirtyRow).getByRole("link", { name: /#150 Draft/ })).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /#142 Merged/ })).toBeInTheDocument();
  });

  it("disables selection on base, current, and dirty-worktree branches", async () => {
    const user = userEvent.setup();
    renderBranchTable();

    expect(screen.getByRole("checkbox", { name: "Select branch main" })).toBeDisabled();
    expect(
      screen.getByRole("checkbox", { name: "Select branch feat/session-badge" }),
    ).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Select branch chore/setup-oxc" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Select Cleanable" }));
    expect(screen.getByText("3 selected")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select branch chore/setup-oxc" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Select branch fix/windows-verbatim-path" }),
    ).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select branch exp/old-layout" })).toBeChecked();
  });

  it("sorts rows by Branch name and emits row selection callback", async () => {
    const user = userEvent.setup();
    const onSelectBranch = vi.fn();
    renderBranchTable(onSelectBranch);

    await user.click(screen.getByRole("button", { name: "Branch" }));
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("chore/setup-oxc");

    await user.click(screen.getByText("feat/git-tree"));
    expect(onSelectBranch).toHaveBeenCalledWith("feat/git-tree");
  });
});
