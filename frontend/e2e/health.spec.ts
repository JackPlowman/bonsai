import { expect, test } from "@playwright/test";

test("renders connected Bonsai health check card using mocked IPC", async ({ page }) => {
  await page.addInitScript(() => {
    window.__BONSAI_MOCK_IPC__ = {
      healthCheck: async () => ({
        status: "ok",
        version: "0.1.0",
        platform: "windows",
      }),
    };
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Bonsai" })).toBeVisible();
  await expect(page.getByText("Connected")).toBeVisible();
  await expect(page.getByText("v0.1.0")).toBeVisible();
  await expect(page.getByText("windows")).toBeVisible();
});
