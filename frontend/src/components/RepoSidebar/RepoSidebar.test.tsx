import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { RepoSidebar } from "@/components/RepoSidebar/RepoSidebar";
import { mockRepos, mockScans } from "@/test/mockFixtures";

describe("RepoSidebar", () => {
  it("renders repo rows with icon, name, and cleanable count badge", () => {
    render(
      <RepoSidebar
        repos={mockRepos}
        selectedRepoId="repo-bonsai"
        scansByRepoId={mockScans}
        refreshingRepoId={null}
        onSelectRepo={vi.fn()}
        onAddRepo={vi.fn()}
        onRefreshRepo={vi.fn()}
        onRemoveRepo={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "bonsai" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "api-gateway" })).toBeInTheDocument();
    // bonsai has 3 cleanable branches (chore/setup-oxc, fix/windows-verbatim-path, exp/old-layout)
    expect(screen.getByTitle("3 cleanable branches")).toBeInTheDocument();
  });

  it("handles selecting, adding, refreshing, and removing repositories", async () => {
    const user = userEvent.setup();
    const onSelectRepo = vi.fn();
    const onAddRepo = vi.fn();
    const onRefreshRepo = vi.fn();
    const onRemoveRepo = vi.fn();

    render(
      <RepoSidebar
        repos={mockRepos}
        selectedRepoId="repo-bonsai"
        scansByRepoId={mockScans}
        refreshingRepoId={null}
        onSelectRepo={onSelectRepo}
        onAddRepo={onAddRepo}
        onRefreshRepo={onRefreshRepo}
        onRemoveRepo={onRemoveRepo}
      />,
    );

    await user.click(screen.getByRole("button", { name: "api-gateway" }));
    expect(onSelectRepo).toHaveBeenCalledWith("repo-gateway");

    await user.click(screen.getByRole("button", { name: "Add Repository" }));
    expect(onAddRepo).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Refresh bonsai" }));
    expect(onRefreshRepo).toHaveBeenCalledWith("repo-bonsai");

    await user.click(screen.getByRole("button", { name: "Remove bonsai" }));
    expect(onRemoveRepo).toHaveBeenCalledWith("repo-bonsai");
  });

  it("shows empty state when no repositories are tracked", () => {
    render(
      <RepoSidebar
        repos={[]}
        selectedRepoId={null}
        scansByRepoId={{}}
        refreshingRepoId={null}
        onSelectRepo={vi.fn()}
        onAddRepo={vi.fn()}
        onRefreshRepo={vi.fn()}
        onRemoveRepo={vi.fn()}
      />,
    );

    expect(screen.getByText("No repositories tracked yet.")).toBeInTheDocument();
  });
});
