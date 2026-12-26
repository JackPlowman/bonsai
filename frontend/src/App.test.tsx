import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { healthCheck } from "@/api/client";
import { App } from "@/App";

vi.mock("@/api/client", () => ({
  healthCheck: vi.fn(),
}));

const mockHealthCheck = vi.mocked(healthCheck);

describe("App", () => {
  beforeEach(() => {
    mockHealthCheck.mockReset();
  });

  it("renders connected backend status after health_check resolves", async () => {
    mockHealthCheck.mockResolvedValueOnce({
      status: "ok",
      version: "0.1.0",
      platform: "windows",
    });

    render(<App />);

    expect(screen.getByText("Checking...")).toBeInTheDocument();
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("ok")).toBeInTheDocument();
    expect(screen.getByText("v0.1.0")).toBeInTheDocument();
    expect(screen.getByText("windows")).toBeInTheDocument();
  });

  it("shows error state and recovers when Retry is clicked", async () => {
    const user = userEvent.setup();
    mockHealthCheck.mockRejectedValueOnce(new Error("Backend unreachable")).mockResolvedValueOnce({
      status: "ok",
      version: "0.1.0",
      platform: "macos",
    });

    render(<App />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Backend unreachable");
    expect(screen.getByText("Disconnected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByText("Connected")).toBeInTheDocument();
    });
    expect(screen.getByText("macos")).toBeInTheDocument();
    expect(mockHealthCheck).toHaveBeenCalledTimes(2);
  });
});
