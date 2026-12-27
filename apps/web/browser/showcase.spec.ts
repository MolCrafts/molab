import { expect, test } from "@playwright/test";

test("Mock index opens real routes, including stopped runs and all document classes", async ({
  page,
}) => {
  await page.goto("/mock");
  await expect(page.getByRole("heading", { name: "Molab 界面预览" })).toBeVisible();
  await page.getByRole("tab", { name: "运行", exact: true }).click();
  await page.getByRole("searchbox").fill("stopped");
  await expect(page.getByRole("link").first()).toContainText(/.+/);
  await page.getByRole("tab", { name: "知识", exact: true }).click();
  await expect(page.getByRole("link", { name: /Manuscript/ })).toHaveAttribute("href", /\.tex$/);
  await page.getByRole("tab", { name: "边界与异常" }).click();
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: /空项目/ }).click();
  const project = await popup;
  await expect(project.getByRole("heading", { name: "No experiments yet" })).toBeVisible();
});

test("Retry recovers a failed project inventory without leaking into the next page", async ({
  page,
}) => {
  await page.goto("/projects/protein-folding/experiments?mock=project-error");
  await expect(page.getByText("Could not load Protein Folding.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Refresh projects" }).click();
  await expect(page.getByRole("row", { name: /AlphaFold Baseline/ })).toBeVisible();
  await page.goto("/projects/review/experiments/review-grid/runs?mock=grid");
  const grid = page.getByRole("table", { name: "Runs" });
  await grid.getByRole("button", { name: "Open use_cache true" }).click();
  // 256 runs in two groups, below the header.
  await expect(grid.getByRole("row")).toHaveCount(1 + 2 + 256);
  await page.goto("/mock");
  await expect(page.getByText(/52 个运行/)).toBeVisible();
});

test("Publish a selected experiment into the offline sharing view", async ({ page }) => {
  await page.goto("/publish");
  await page.getByRole("combobox").selectOption("nve-drift");
  await page.getByRole("checkbox", { name: "Integrator Benchmark" }).check();
  await page.getByRole("button", { name: "Preview shared data" }).click();
  await expect(page.getByText(/1 experiments · 0 runs/)).toBeVisible();
  await page.getByRole("button", { name: "Publish reviewed data" }).click();
  await page.getByRole("link", { name: "Invite collaborators" }).click();
  await expect(page.getByText("Sam Rivera", { exact: false })).toBeVisible();
});
