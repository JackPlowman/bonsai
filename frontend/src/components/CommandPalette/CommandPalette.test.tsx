import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CommandPalette } from "@/components/CommandPalette/CommandPalette";
import { mockRepos, mockScans, mockSessions } from "@/test/mockFixtures";

describe("CommandPalette", () => {
  it("indexes repositories, branches, and AI session prompts for quick jump", async () => {
    const user = userEvent.setup();
    const onSelectRepo = vi.fn();
    const onSelectBranch = vi.fn();
    const onSelectSession = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <CommandPalette
        open
        onOpenChange={onOpenChange}
        repos={mockRepos}
        branches={mockScans["repo-bonsai"]?.branches ?? []}
        sessions={mockSessions["repo-bonsai"] ?? []}
        onSelectRepo={onSelectRepo}
        onSelectBranch={onSelectBranch}
        onSelectSession={onSelectSession}
      />,
    );

    const search = screen.getByPlaceholderText("Search repositories, branches, or AI sessions...");
    await user.type(search, "deterministic lane coloring");

    const sessionItem = await screen.findByText("Build GitTree Bezier layout");
    await user.click(sessionItem);

    expect(onSelectSession).toHaveBeenCalledWith(mockSessions["repo-bonsai"]?.[0]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("toggles open when Ctrl+K is pressed", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <CommandPalette
        open={false}
        onOpenChange={onOpenChange}
        repos={mockRepos}
        branches={[]}
        sessions={[]}
        onSelectRepo={vi.fn()}
        onSelectBranch={vi.fn()}
        onSelectSession={vi.fn()}
      />,
    );

    await user.keyboard("{Control>}k{/Control}");
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});
