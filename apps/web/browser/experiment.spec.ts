import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";

// distil-mace-les · peo-gen0, as the lab recorded it (mocks/db/distilMaceLes.ts).
const experiment =
  "/projects/01a274ba-c39c-7ec2-9020-b6aaf6accf28/experiments/01a27e63-3823-7cfc-8432-cd1975d6f65e";

test("the experiment tabs read Overview · Metrics · Runs · Parameters · Workflow · Knowledge · Assets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(experiment);
  const views = page.getByRole("tablist", { name: "Views" });
  const names = (await views.getByRole("tab").allInnerTexts()).map((name) =>
    name.replace(/\s+/g, " ").trim(),
  );
  expect(names.map((name) => name.replace(/ \d+$/, ""))).toEqual([
    "Overview",
    "Metrics",
    "Runs",
    "Parameters",
    "Workflow",
    "Knowledge",
    "Assets",
  ]);
  expect(names[2]).toMatch(/^Runs \d+$/);
});

test("Needs attention keeps superseded runs open and marks them resolved", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(experiment);
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention.getByText(/^\d+ superseded by a rerun$/)).toBeVisible();
  await expect(attention.getByRole("button", { name: /^Rerun / }).first()).toBeVisible();
  const before = Number(
    ((await attention.getByRole("heading").innerText()).match(/(\d+) open/) ?? [])[1],
  );
  expect(before).toBeGreaterThan(0);
  await expect(page.locator(".fui-Button--primary")).toHaveCount(0);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await accessibilityViolations(page)).toEqual([]);
  }
  await attention.getByRole("button", { name: "Mark resolved" }).first().click();
  await expect(attention.getByRole("heading")).toContainText(`${before - 1} open`);
  await attention.getByRole("button", { name: "Show resolved" }).click();
  await expect(attention.getByRole("button", { name: "Reopen" }).first()).toBeVisible();
});

test("Metrics starts on the commonest kind with the legend inside each plot", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${experiment}/metrics`);
  await expect(page.getByText("kind = train-monitor")).toBeVisible();
  const chart = page.getByRole("region", { name: /eval/i }).first();
  await expect(chart).toBeVisible();
  await expect(chart.getByLabel("Vega visualization", { exact: true })).toBeVisible();
});

test("Runs: ticked runs compare in Metrics; the parameters say what differs", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${experiment}/runs?kind=train-monitor`);
  const boxes = page.getByRole("table", { name: "Runs" }).getByRole("checkbox");
  for (const index of [1, 2, 3]) await boxes.nth(index).check();
  await expect(page.getByText("3 selected")).toBeVisible();
  await page.getByRole("button", { name: "Compare 3 in Metrics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Comparing 3 runs" })).toBeVisible();
  await expect(page.getByText(/^Parameters that differ: /)).toBeVisible();
  await expect(page.getByText("eval ± sd").first()).toBeVisible();
});

test("Parameters splits what varies, the job identifier and what one run set", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${experiment}/parameters`);
  await expect(page.getByRole("region", { name: "Parameters" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Identifier" })).toBeVisible();
  await page.getByRole("button", { name: "Group Runs by kind" }).click();
  await expect(page).toHaveURL(/\/runs\?group=kind$/);
  await expect(page.getByRole("cell", { name: /^kind = train-monitor/ })).toBeVisible();
});

test("Workflow, none bound, says how the runs got here and how to bind one", async ({ page }) => {
  await page.goto(`${experiment}/workflow`);
  await expect(page.getByRole("heading", { name: "No workflow bound yet" })).toBeVisible();
  await expect(page.getByText(/recorded without a workflow/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Workflow guide" })).toBeVisible();
});

test("Assets opens nothing until an asset is picked", async ({ page }) => {
  await page.goto(`${experiment}/assets`);
  await expect(page.getByText("Pick an asset to preview it")).toBeVisible();
});
