import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SettingsDialog } from "@/components/Settings/SettingsDialog";
import { mockRepos, mockSettings } from "@/test/mockFixtures";

describe("SettingsDialog", () => {
  it("saves updated settings and repository base branch override", async () => {
    const user = userEvent.setup();
    const onSaveSettings = vi.fn().mockResolvedValue(undefined);
    const onSaveBaseBranch = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    render(
      <SettingsDialog
        open
        onOpenChange={onOpenChange}
        settings={mockSettings}
        selectedRepo={mockRepos[0] ?? null}
        onSaveSettings={onSaveSettings}
        onSaveBaseBranch={onSaveBaseBranch}
      />,
    );

    const staleInput = screen.getByLabelText("Stale branch threshold (days)");
    await user.clear(staleInput);
    await user.type(staleInput, "14");

    await user.selectOptions(
      screen.getByLabelText("Preferred terminal for session resume"),
      "PowerShell",
    );
    await user.click(screen.getByRole("switch", { name: "Show GitHub PR status badges" }));

    const baseInput = screen.getByLabelText(/Base branch for/);
    await user.clear(baseInput);
    await user.type(baseInput, "develop");

    await user.click(screen.getByRole("button", { name: "Save Settings" }));

    expect(onSaveSettings).toHaveBeenCalledWith({
      staleThresholdDays: 14,
      preferredTerminal: "PowerShell",
      showPrBadges: false,
    });
    expect(onSaveBaseBranch).toHaveBeenCalledWith("repo-bonsai", "develop");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
