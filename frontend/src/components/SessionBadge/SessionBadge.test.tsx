import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "@/api/client";
import { SessionBadge } from "@/components/SessionBadge/SessionBadge";
import { SessionLinkPicker } from "@/components/SessionBadge/SessionLinkPicker";
import { mockSessions } from "@/test/mockFixtures";
import type { AiSession } from "@/types/ipc";

vi.mock("@/api/client", () => ({
  getSessionPreview: vi.fn(),
}));

const bonsaiSessions = mockSessions["repo-bonsai"] ?? [];

function requireSession(index: number): AiSession {
  const session = bonsaiSessions[index];
  if (!session) {
    throw new Error(`Missing fixture session at index ${index}`);
  }
  return session;
}

describe("SessionBadge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows live dot, loads transcript preview, and resumes in terminal", async () => {
    const user = userEvent.setup();
    const liveSession = requireSession(0);
    const onResume = vi.fn().mockResolvedValue(undefined);
    const onUnlink = vi.fn().mockResolvedValue(undefined);

    vi.mocked(api.getSessionPreview).mockResolvedValueOnce({
      provider: "claude",
      sessionId: liveSession.sessionId,
      firstPrompt: "Help implement deterministic lane coloring.",
      lastMessages: [
        { role: "user", text: "Add Bezier curves" },
        { role: "assistant", text: "Updated buildBezierPath and tests." },
      ],
    });

    render(
      <SessionBadge
        session={liveSession}
        cwd="C:\\Users\\dev\\projects\\bonsai"
        onResume={onResume}
        onUnlink={onUnlink}
      />,
    );

    expect(screen.getByLabelText("Live session")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Claude session/ }));
    expect(await screen.findByText("First Prompt")).toBeInTheDocument();
    expect(screen.getByText("Updated buildBezierPath and tests.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Resume in Terminal" }));
    await waitFor(() => {
      expect(onResume).toHaveBeenCalledWith(liveSession, liveSession.projectPath);
    });

    await user.click(screen.getByRole("button", { name: "Unlink" }));
    expect(onUnlink).toHaveBeenCalledWith(liveSession);
  });

  it("marks missing transcripts as Expired and disables Resume in Terminal", async () => {
    const user = userEvent.setup();
    const expiredSession = requireSession(1);

    render(
      <SessionBadge
        session={expiredSession}
        cwd="C:\\Users\\dev\\projects\\bonsai"
        onResume={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByText("Expired")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Gemini session/ }));
    expect(screen.getByRole("button", { name: "Resume in Terminal" })).toBeDisabled();
    expect(screen.getByText(/30-day retention policy/i)).toBeInTheDocument();
  });
});

describe("SessionLinkPicker", () => {
  it("links a chosen discovered session to the branch", async () => {
    const user = userEvent.setup();
    const onLink = vi.fn().mockResolvedValue(undefined);

    render(
      <SessionLinkPicker branchName="chore/setup-oxc" sessions={bonsaiSessions} onLink={onLink} />,
    );

    await user.click(screen.getByRole("button", { name: "Link AI session to chore/setup-oxc" }));
    await user.click(screen.getByText("Build GitTree Bezier layout"));
    expect(onLink).toHaveBeenCalledWith("chore/setup-oxc", requireSession(0));
  });
});
