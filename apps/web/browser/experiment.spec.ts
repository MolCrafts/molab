import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";
import { bounds } from "./bounds";

// distil-mace-les · peo-gen0, as the lab recorded it (mocks/db/distilMaceLes.ts).
const experiment =
  "/projects/01a274ba-c39c-7ec2-9020-b6aaf6accf28/experiments/01a27e63-3823-7cfc-8432-cd1975d6f65e";

test("the experiment tabs read Overview · Runs · Metrics · Workflow · Parameters · Knowledge · Assets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(experiment);
  const views = page.getByRole("tablist", { name: "Views" });
  await expect(views.getByRole("tab", { name: /^Assets/ })).toBeVisible();
  await expect(views.getByRole("tab")).toHaveCount(7);
  for (const [index, name] of [
    "Overview",
    "Runs",
    "Metrics",
    "Workflow",
    "Parameters",
    "Knowledge",
    "Assets",
  ].entries())
    await expect(views.getByRole("tab").nth(index)).toHaveAccessibleName(name);
});

test("Needs attention counts each problem, opens its runs and drops a resolved one", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(experiment);
  const attention = page.getByTestId("editor").getByRole("region", { name: "Needs attention" });
  await expect(attention).toContainText("1 ended with an error");
  await expect(attention).toContainText("2 lost their process");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await accessibilityViolations(page)).toEqual([]);
  }
  await attention.getByRole("button", { name: "Mark resolved" }).first().click();
  await expect(attention).not.toContainText("ended with an error");
  await expect(attention).toContainText("2 lost their process");
  await attention.getByRole("button", { name: "Show" }).first().click();
  await expect(page).toHaveURL(/\/runs\?status=interrupted$/);
  await expect(page.getByRole("table", { name: "Runs" }).locator("tbody tr")).toHaveCount(2);
});

test("Metrics draws a chart for each metric and names the series by system", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${experiment}/metrics`);
  await expect(page.getByRole("list", { name: "Series" }).getByRole("listitem")).toHaveText([
    "peo_dp5_n4",
    "peo_dp25_n4",
    "peo_dp25_n25",
  ]);
  const chart = page.getByRole("region", { name: "F_RMSE (meV/Å)", exact: true });
  await expect(chart.locator("canvas.marks, svg.marks")).toBeVisible({ timeout: 20_000 });
});

test("Runs: ticked runs compare in Metrics", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${experiment}/runs?kind=train-monitor`);
  const boxes = page.getByRole("table", { name: "Runs" }).getByRole("checkbox");
  for (const index of [1, 2, 3]) await boxes.nth(index).check();
  await expect(page.getByText("3 selected")).toBeVisible();
  await page.getByRole("button", { name: "Open in Metrics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Comparing 3 runs" })).toBeVisible();
  await expect(page.locator("canvas.marks, svg.marks").first()).toBeVisible({ timeout: 20_000 });
});

test("Parameters filters by what varies, holds one value or is set on one run", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${experiment}/parameters`);
  const rows = page.getByRole("table", { name: "Parameters" }).locator("tbody tr");
  await expect(rows).toHaveCount(11);
  await page.getByRole("button", { name: "Varies 6" }).click();
  await expect(rows).toHaveCount(6);
  await page.getByRole("searchbox", { name: "Filter parameters" }).fill("system");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("peo_dp25_n25");
});

test("Workflow, none bound, says how the runs got here and how to bind one", async ({ page }) => {
  await page.goto(`${experiment}/workflow`);
  await expect(page.getByRole("heading", { name: "No workflow bound yet" })).toBeVisible();
  await expect(page.getByText(/recorded without a workflow/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Workflow guide" })).toBeVisible();
});

test("Assets lists the files and previews the one picked", async ({ page }) => {
  await page.goto(`${experiment}/assets`);
  const table = page.getByRole("table", { name: "Assets" });
  await expect(table).toBeVisible();
  await expect(page.getByRole("region", { name: "Used by" })).toHaveCount(0);
  await table
    .getByRole("button", { name: /^teacher-md/ })
    .first()
    .click();
  await expect(page.getByRole("link", { name: /^Download/ }).first()).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`Runs (${scheme}): rows stay inside the pane and numbers end under their header`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`${experiment}/runs`);
    const table = page.getByRole("table", { name: "Runs" });
    const cells = table.locator("tbody tr").first().getByRole("cell");
    const pane = await bounds(page.getByRole("main", { name: "Editor" }));
    expect((await bounds(cells.last())).right).toBeLessThanOrEqual(pane.right + 1);
    const heads = table.getByRole("columnheader");
    for (const name of ["Attempts", "Duration"]) {
      const index = await heads.evaluateAll(
        (all, label) => all.findIndex((head) => head.textContent?.startsWith(label)),
        name,
      );
      const [head, cell] = [await bounds(heads.nth(index)), await bounds(cells.nth(index))];
      expect(Math.abs(cell.right - head.right)).toBeLessThan(2);
    }
    expect(await accessibilityViolations(page)).toEqual([]);
  });
}
