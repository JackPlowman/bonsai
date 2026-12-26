import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "@/api/client";
import { App } from "@/App";
import {
  mockCommits,
  mockPrStatuses,
  mockRepos,
  mockScans,
  mockSessions,
  mockSettings,
} from "@/test/mockFixtures";

vi.mock("@/api/client", () => ({
  listRepos: vi.fn(),
  getSettings: vi.fn(),
  scanRepo: vi.fn(),
  getPrStatuses: vi.fn(),
  getGitTree: vi.fn(),
  discoverSessions: vi.fn(),
  getSessionPreview: vi.fn(),
  linkSession: vi.fn(),
  unlinkSession: vi.fn(),
  resumeSessionInTerminal: vi.fn(),
  deleteBranches: vi.fn(),
  restoreBranch: vi.fn(),
  fetchRepo: vi.fn(),
  pickRepoFolder: vi.fn(),
  addRepo: vi.fn(),
  removeRepo: vi.fn(),
  updateRepoBaseBranch: vi.fn(),
  updateSettings: vi.fn(),
  onRepoUpdated: vi.fn().mockResolvedValue(() => undefined),
}));

describe("App shell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listRepos).mockResolvedValue(mockRepos);
    vi.mocked(api.getSettings).mockResolvedValue(mockSettings);
    vi.mocked(api.scanRepo).mockImplementation(async (id) => {
      const scan = mockScans[id];
      if (!scan) {
        throw new Error(`Missing mock scan for ${id}`);
      }
      return scan;
    });
    vi.mocked(api.getPrStatuses).mockImplementation(async (id) => {
      return mockPrStatuses[id] ?? { available: true, reason: null, pullRequests: [] };
    });
    vi.mocked(api.getGitTree).mockImplementation(async (id) => mockCommits[id] ?? []);
    vi.mocked(api.discoverSessions).mockImplementation(async (id) => mockSessions[id] ?? []);
  });

  it("loads repositories and switches active repo when clicked in RepoSidebar", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole("heading", { name: "bonsai" })).toBeInTheDocument();
    expect(await screen.findByText("6 local branches")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "api-gateway" }));

    expect(await screen.findByRole("heading", { name: "api-gateway" })).toBeInTheDocument();
    expect(await screen.findByText("2 local branches")).toBeInTheDocument();
  });
});
