import { expect, test } from "@playwright/test";

// The lab project the mocks carry (mocks/db/distil.ts): real runs and metrics.
const METRICS = "/projects/01a274ba-c39c-7ec2-9020-b6aaf6accf28/metrics";

test.describe("Project · Metrics", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("charts group by metric or experiment, and pinned ones head the page", async ({ page }) => {
    await page.goto(METRICS);
    await expect(page.getByRole("tab", { name: "Metrics" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const heads = page
      .getByRole("tabpanel", { name: "metrics" })
      .getByRole("heading", { level: 2 });
    await expect(heads).toHaveText([
      /^Pinned/,
      /^F_RMSE/,
      /^E_RMSE_per_atom/,
      /^steps_per_s_per_seed/,
    ]);
    await expect(page.locator("canvas.marks, svg.marks").first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole("combobox", { name: "Group by" }).click();
    await page.getByRole("option", { name: "Experiment" }).click();
    await expect(heads).toHaveText([/^Pinned/, /^gen0/, /^peo-gen0/]);
  });

  test("Pin saves the chart to the project's pins", async ({ page }) => {
    await page.goto(METRICS);
    const put = page.waitForRequest(
      (request) => request.method() === "PUT" && request.url().endsWith("/metrics-views"),
    );
    await page.getByRole("button", { name: "Pin gen0", exact: true }).first().click();
    await put;
    // A pin holds the metric, so its chart of each experiment joins the two there.
    await expect(page.getByRole("heading", { name: "Pinned 4" })).toBeVisible();
  });

  test("Readers lists every reader, tests one and spells the add command", async ({ page }) => {
    await page.goto(METRICS);
    await page.getByRole("button", { name: "Chart settings" }).click();
    await page.getByRole("button", { name: "Readers…" }).click();
    const list = page.getByRole("list", { name: "Readers" });
    await expect(list.getByRole("listitem")).toHaveCount(5);
    const molab = list.getByRole("listitem").filter({ hasText: "molab metrics" });
    await expect(molab).toContainText("Built-in");
    await expect(molab).toContainText("24 files");
    const edr = list.getByRole("listitem").filter({ hasText: "gromacs_edr" });
    await expect(edr).toContainText("molpy");
    await expect(edr).toContainText("0 files");
    const mdLog = list.getByRole("listitem").filter({ hasText: "md_log" });
    await expect(mdLog).toContainText("61 files · 42 unreadable");

    await page.getByRole("button", { name: "Actions for md_log" }).click();
    await page.getByRole("menuitem", { name: "Test on matching files" }).click();
    const result = page.getByRole("region", { name: "Test result for md_log" });
    await expect(result).toContainText("19 of 61 files read.");
    await expect(result).toContainText("42 files could not be read");

    const add = page.getByRole("region", { name: "Add a reader" });
    await add.getByRole("textbox", { name: "Python file" }).fill("work/readers/lammps_thermo.py");
    await add.getByRole("textbox", { name: "Class" }).fill("Thermo");
    await add.getByRole("textbox", { name: "Files it reads" }).fill("**/run.log");
    await expect(add.getByText("**/run.log is already read by md_log.")).toBeVisible();
    await expect(
      add.getByText(
        "molab project readers add work/readers/lammps_thermo.py:Thermo --name lammps_thermo --pattern '**/run.log' -p distil-mace-les",
      ),
    ).toBeVisible();
  });
});

test("Metrics charts stay inside the pane and reflow to one column at every level", async ({
  page,
}) => {
  const experiment = METRICS.replace(
    /metrics$/,
    "experiments/01a27e63-3823-7cfc-8432-cd1975d6f65e",
  );
  for (const url of [
    METRICS,
    `${experiment}/metrics`,
    `${experiment}/runs/01a283a3-fe59-75f7-b469-71646efab807?tab=metrics`,
  ]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    const plots = page
      .getByRole("tabpanel", { name: "metrics" })
      .locator("svg.marks:visible, canvas.marks:visible");
    await expect(plots.first()).toBeVisible({ timeout: 20_000 });
    for (const width of [1440, 1024, 420]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(async () => {
        const boxes = await plots.evaluateAll((nodes) =>
          nodes.map((node) => {
            const { x, right, width } = node.getBoundingClientRect();
            return { x: Math.round(x), right, width, available: node.parentElement?.clientWidth };
          }),
        );
        expect(boxes.length).toBeGreaterThan(0);
        const columns = new Set(boxes.map((box) => box.x)).size;
        if (width === 420) expect(columns).toBe(1);
        if (width === 1440) expect(columns).toBeGreaterThan(1);
        for (const box of boxes) {
          expect(box.width).toBeGreaterThan(0);
          expect(box.right).toBeLessThanOrEqual(width);
          expect(Math.abs(box.width - (box.available ?? 0))).toBeLessThanOrEqual(1);
        }
      }).toPass({ timeout: 10_000 });
    }
  }
});

test("published metrics fill the responsive frame after resizing", async ({ page }) => {
  await page.goto("/shared/projects/nve-drift");
  const runs = page.getByRole("region", { name: "Published runs" });
  await runs.locator("summary").first().click();
  const plot = runs.locator("figure canvas.marks").first();
  await expect(plot).toBeVisible();
  for (const width of [1440, 420]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        plot.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          const frame = node.closest("figure")?.clientWidth;
          return (
            rect.width > 0 &&
            frame === rect.width &&
            Math.abs(rect.height - (rect.width * 3) / 4) <= 1
          );
        }),
      )
      .toBe(true);
  }
});
