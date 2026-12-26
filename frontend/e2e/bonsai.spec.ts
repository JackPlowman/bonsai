import { expect, test } from "@playwright/test";

test.describe("Bonsai E2E user flows", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const repos = [
        {
          id: "repo-bonsai",
          name: "bonsai",
          path: "C:\\Users\\dev\\projects\\bonsai",
          baseBranch: "main",
          createdAt: "2026-12-01T10:00:00Z",
          updatedAt: "2026-12-26T09:00:00Z",
        },
        {
          id: "repo-gateway",
          name: "api-gateway",
          path: "C:\\Users\\dev\\projects\\api-gateway",
          baseBranch: "main",
          createdAt: "2026-12-05T10:00:00Z",
          updatedAt: "2026-12-25T16:30:00Z",
        },
      ];

      let bonsaiBranches = [
        {
          name: "main",
          isCurrent: true,
          isBase: true,
          upstream: "origin/main",
          upstreamGone: false,
          ahead: 0,
          behind: 0,
          lastCommitSha: "a1b2c3d4e5f6",
          lastCommitDate: "2 hours ago",
          lastCommitTimestamp: 1766736000,
          lastCommitSubject: "Add repository and session file watcher",
          status: "active" as const,
          isStale: false,
          worktreePath: "C:\\Users\\dev\\projects\\bonsai",
          worktreeDirty: false,
          uncommittedCount: 0,
        },
        {
          name: "feat/git-tree",
          isCurrent: false,
          isBase: false,
          upstream: "origin/feat/git-tree",
          upstreamGone: false,
          ahead: 2,
          behind: 0,
          lastCommitSha: "b2c3d4e5f6a1",
          lastCommitDate: "30 minutes ago",
          lastCommitTimestamp: 1766741400,
          lastCommitSubject: "Render SVG Bezier lanes in GitTree",
          status: "active" as const,
          isStale: false,
          worktreePath: "C:\\Users\\dev\\projects\\bonsai-wt-tree",
          worktreeDirty: false,
          uncommittedCount: 0,
        },
        {
          name: "feat/session-badge",
          isCurrent: false,
          isBase: false,
          upstream: "origin/feat/session-badge",
          upstreamGone: false,
          ahead: 1,
          behind: 0,
          lastCommitSha: "c3d4e5f6a1b2",
          lastCommitDate: "10 minutes ago",
          lastCommitTimestamp: 1766742600,
          lastCommitSubject: "Wire live activity dot for Claude transcripts",
          status: "active" as const,
          isStale: false,
          worktreePath: "C:\\Users\\dev\\projects\\bonsai-wt-dirty",
          worktreeDirty: true,
          uncommittedCount: 3,
        },
        {
          name: "chore/setup-oxc",
          isCurrent: false,
          isBase: false,
          upstream: "origin/chore/setup-oxc",
          upstreamGone: false,
          ahead: 0,
          behind: 0,
          lastCommitSha: "d4e5f6a1b2c3",
          lastCommitDate: "3 days ago",
          lastCommitTimestamp: 1766484000,
          lastCommitSubject: "Configure Oxlint and Oxfmt sorting rules",
          status: "merged" as const,
          isStale: false,
          worktreePath: null,
          worktreeDirty: false,
          uncommittedCount: 0,
        },
        {
          name: "exp/old-layout",
          isCurrent: false,
          isBase: false,
          upstream: null,
          upstreamGone: false,
          ahead: 0,
          behind: 0,
          lastCommitSha: "f6a1b2c3d4e5",
          lastCommitDate: "45 days ago",
          lastCommitTimestamp: 1762855200,
          lastCommitSubject: "Prototype early sidebar layout",
          status: "merged" as const,
          isStale: true,
          worktreePath: null,
          worktreeDirty: false,
          uncommittedCount: 0,
        },
      ];

      let settings = {
        staleThresholdDays: 30,
        preferredTerminal: "wt.exe",
        showPrBadges: true,
      };

      const deletedBackup = new Map<string, (typeof bonsaiBranches)[number]>();

      window.__BONSAI_MOCK_IPC__ = {
        listRepos: async () => repos,
        getSettings: async () => settings,
        updateSettings: async (next) => {
          settings = next;
          return settings;
        },
        scanRepo: async (repoId) => ({
          repoId,
          repoName: repoId === "repo-bonsai" ? "bonsai" : "api-gateway",
          repoPath:
            repoId === "repo-bonsai"
              ? "C:\\Users\\dev\\projects\\bonsai"
              : "C:\\Users\\dev\\projects\\api-gateway",
          baseBranch: "main",
          staleThresholdDays: settings.staleThresholdDays,
          worktrees: [],
          branches: repoId === "repo-bonsai" ? bonsaiBranches : [bonsaiBranches[0]!],
        }),
        deleteBranches: async (_repoId, requests) => ({
          outcomes: requests.map((req) => {
            const target = bonsaiBranches.find((b) => b.name === req.name);
            if (target) {
              deletedBackup.set(req.name, target);
              bonsaiBranches = bonsaiBranches.filter((b) => b.name !== req.name);
            }
            return {
              name: req.name,
              deleted: Boolean(target),
              tipSha: target?.lastCommitSha ?? null,
              removedWorktree: null,
              error: null,
            };
          }),
        }),
        restoreBranch: async (_repoId, name, sha) => {
          const restored = deletedBackup.get(name);
          if (restored) {
            bonsaiBranches = [...bonsaiBranches, restored];
          }
          return { name, sha };
        },
        getPrStatuses: async (repoId) =>
          repoId === "repo-bonsai"
            ? {
                available: true,
                reason: null,
                pullRequests: [
                  {
                    branchName: "feat/git-tree",
                    number: 145,
                    state: "OPEN",
                    url: "https://github.com/JackPlowman/bonsai/pull/145",
                    reviewDecision: "APPROVED",
                    isDraft: false,
                  },
                ],
              }
            : { available: true, reason: null, pullRequests: [] },
        getGitTree: async (repoId) =>
          repoId === "repo-bonsai"
            ? [
                {
                  sha: "b2c3d4e5f6a1",
                  shortSha: "b2c3d4e",
                  parents: ["a1b2c3d4e5f6"],
                  refs: [{ name: "feat/git-tree", kind: "branch", isHead: false }],
                  subject: "Render SVG Bezier lanes in GitTree",
                  author: "Jack Plowman",
                  relativeDate: "30 minutes ago",
                  timestamp: 1766741400,
                },
                {
                  sha: "a1b2c3d4e5f6",
                  shortSha: "a1b2c3d",
                  parents: [],
                  refs: [{ name: "main", kind: "branch", isHead: true }],
                  subject: "Add repository and session file watcher",
                  author: "Jack Plowman",
                  relativeDate: "2 hours ago",
                  timestamp: 1766736000,
                },
              ]
            : [],
        discoverSessions: async (repoId) =>
          repoId === "repo-bonsai"
            ? [
                {
                  provider: "claude",
                  sessionId: "claude-sess-001",
                  title: "Build GitTree Bezier layout",
                  projectPath: "C:\\Users\\dev\\projects\\bonsai-wt-tree",
                  transcriptPath: "C:\\Users\\dev\\.claude\\projects\\wt\\claude-sess-001.jsonl",
                  modifiedAt: "2026-12-26T09:59:30Z",
                  modifiedTimestamp: 1766743170,
                  isLive: true,
                  isExpired: false,
                  matchedBranch: "feat/git-tree",
                  linkedExplicitly: true,
                  firstPrompt: "Help implement deterministic lane coloring.",
                },
                {
                  provider: "gemini",
                  sessionId: "gemini-sess-002",
                  title: "Audit session badge tooltips",
                  projectPath: "C:\\Users\\dev\\projects\\bonsai-wt-dirty",
                  transcriptPath: "C:\\Users\\dev\\.gemini\\tmp\\bonsai\\chats\\session-002.jsonl",
                  modifiedAt: "2026-11-10T12:00:00Z",
                  modifiedTimestamp: 1762776000,
                  isLive: false,
                  isExpired: true,
                  matchedBranch: "feat/session-badge",
                  linkedExplicitly: true,
                  firstPrompt: "Check accessibility labels.",
                },
              ]
            : [],
        getSessionPreview: async () => ({
          provider: "claude",
          sessionId: "claude-sess-001",
          firstPrompt: "Help implement deterministic lane coloring.",
          lastMessages: [{ role: "assistant", text: "Bezier rail layout completed." }],
        }),
        resumeSessionInTerminal: async () => {
          // Recorded via toast confirmation in UI.
        },
        onRepoUpdated: () => () => undefined,
      };
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "bonsai" })).toBeVisible();
  });

  test("switches repos, filters branches, and verifies dirty worktree guard", async ({ page }) => {
    await expect(
      page.getByRole("checkbox", { name: "Select branch feat/session-badge" }),
    ).toBeDisabled();
    await expect(page.getByRole("link", { name: /#145 Approved/ }).first()).toBeVisible();

    await page.getByRole("tab", { name: /Stale/ }).click();
    await expect(page.getByText("exp/old-layout")).toBeVisible();
    await expect(page.getByText("feat/git-tree").first()).toBeVisible(); // still in GitTree

    await page.getByRole("button", { name: "api-gateway", exact: true }).click();
    await expect(page.getByRole("heading", { name: "api-gateway" })).toBeVisible();
  });

  test("deletes merged branch safely and restores it via 1-click Undo toast", async ({ page }) => {
    await page.getByRole("button", { name: "Delete branch chore/setup-oxc" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("button", { name: "Delete (-d)" }).click();

    await expect(page.getByText("Deleted branch 'chore/setup-oxc'")).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete branch chore/setup-oxc" })).toHaveCount(
      0,
    );

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Restored branch 'chore/setup-oxc'")).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete branch chore/setup-oxc" })).toBeVisible();
  });

  test("opens SessionBadge preview popover and resumes session in terminal", async ({ page }) => {
    await page
      .getByRole("button", { name: /Claude session/i })
      .first()
      .click();
    await expect(page.getByText("First Prompt")).toBeVisible();
    await expect(page.getByText("Bezier rail layout completed.")).toBeVisible();

    await page.getByRole("button", { name: "Resume in Terminal" }).click();
    await expect(page.getByText(/Resuming claude session/i)).toBeVisible();
  });

  test("searches AI session prompts in CommandPalette and updates Settings", async ({ page }) => {
    await page.keyboard.press("Control+k");
    const search = page.getByPlaceholder("Search repositories, branches, or AI sessions...");
    await search.fill("deterministic lane coloring");
    await page.getByText("Build GitTree Bezier layout").click();

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("Stale branch threshold (days)").fill("21");
    await page.getByLabel("Preferred terminal for session resume").selectOption("PowerShell");
    await page.getByRole("button", { name: "Save Settings" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
