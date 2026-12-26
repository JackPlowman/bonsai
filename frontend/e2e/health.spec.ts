import { expect, test } from "@playwright/test";

test("renders resizable shell, RepoSidebar, and switches selected repository", async ({ page }) => {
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
    window.__BONSAI_MOCK_IPC__ = {
      listRepos: async () => repos,
      getSettings: async () => ({
        staleThresholdDays: 30,
        preferredTerminal: "wt.exe",
        showPrBadges: true,
      }),
      scanRepo: async (repoId) => ({
        repoId,
        repoName: repoId === "repo-bonsai" ? "bonsai" : "api-gateway",
        repoPath:
          repoId === "repo-bonsai"
            ? "C:\\Users\\dev\\projects\\bonsai"
            : "C:\\Users\\dev\\projects\\api-gateway",
        baseBranch: "main",
        staleThresholdDays: 30,
        worktrees: [],
        branches: [
          {
            name: "main",
            isCurrent: true,
            isBase: true,
            upstream: "origin/main",
            upstreamGone: false,
            ahead: 0,
            behind: 0,
            lastCommitSha: "a1b2c3d",
            lastCommitDate: "1 hour ago",
            lastCommitTimestamp: 1766739600,
            lastCommitSubject: "Initial commit",
            status: "active",
            isStale: false,
            worktreePath: null,
            worktreeDirty: false,
            uncommittedCount: 0,
          },
        ],
      }),
      getPrStatuses: async () => ({ available: true, reason: null, pullRequests: [] }),
      getGitTree: async () => [],
      discoverSessions: async () => [],
      onRepoUpdated: () => () => undefined,
    };
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "bonsai" })).toBeVisible();
  await page.getByRole("button", { name: "api-gateway", exact: true }).click();
  await expect(page.getByRole("heading", { name: "api-gateway" })).toBeVisible();
});
