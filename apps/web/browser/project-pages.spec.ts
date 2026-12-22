import { expect, type Page, test } from "@playwright/test";

import { bounds } from "./bounds";

// The lab project the mocks carry (mocks/db/distil.ts): its real runs, anchored to now.
const PROJECT = "/projects/01a274ba-c39c-7ec2-9020-b6aaf6accf28";

const attention = (page: Page) => page.getByRole("region", { name: "Needs attention" });

for (const theme of ["light", "dark"] as const) {
  test.describe(`Project pages, ${theme}`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: theme });

    test("p-ov · the overview reads goal, readouts, the open set and one lane per run", async ({
      page,
    }) => {
      await page.goto(PROJECT);
      const tabs = page.getByRole("tablist", { name: "Views" }).getByRole("tab");
      await expect(tabs).toHaveCount(5);
      for (const [index, name] of [
        "Overview",
        "Metrics",
        /^Experiments\s*8$/,
        /^Knowledge\s*\d+$/,
        /^Assets\s*\d+$/,
      ].entries())
        await expect(tabs.nth(index)).toHaveAccessibleName(name);
      await expect(page.getByRole("heading", { level: 1, name: "distil-mace-les" })).toBeVisible();
      await expect(page.getByText("Goal", { exact: true })).toBeVisible();
      const readouts = page.getByLabel("Project readouts");
      await expect(readouts).toContainText("8 experiments, 3 without runs");
      // A superseded failure stays open until someone resolves it (owner decision 4).
      await expect(attention(page)).toContainText("3 open");
      await expect(
        attention(page).getByRole("list", { name: /superseded by a rerun/ }),
      ).toBeVisible();
      const timeline = page.getByRole("region", { name: /Timeline/ });
      await expect(timeline.getByRole("list", { name: "Legend" })).toBeVisible();
      await expect(timeline.getByText("No runs")).toHaveCount(3);
      // The status bar counts the open set, workspace-wide.
      const bar = page.locator('[data-shell-region="statusbar"]');
      await expect(bar.getByRole("button", { name: /\d+ interrupted/ })).toBeVisible();
      await expect(bar.getByRole("button", { name: /\d+ failed/ })).toBeVisible();
      const glyph = await bounds(attention(page).getByRole("img", { name: "Failed" }).first());
      expect([glyph.width, glyph.height]).toEqual([16, 16]);
    });

    test("p-exp · experiments group by whether they ran", async ({ page }) => {
      await page.goto(`${PROJECT}/experiments`);
      const table = page.getByRole("table", { name: "Experiments" });
      await expect(table.getByRole("rowheader")).toHaveText([/^With runs\s*5$/, /^No runs\s*3$/]);
      await page.getByRole("searchbox", { name: "Filter experiments" }).fill("peo-");
      await expect(table.getByRole("row", { name: /^Experiment peo-/ })).toHaveCount(3);
      await expect(table.getByRole("row", { name: "Experiment cell" })).toHaveCount(0);
    });
  });
}

test.describe("Project overview · resolve", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("st-resolve2 · resolving a group moves it apart and clears the status bar", async ({
    page,
  }) => {
    await page.goto(PROJECT);
    // The status bar counts the open set workspace-wide; resolving three takes three off it.
    const bar = page.locator('[data-shell-region="statusbar"]');
    const open = async (): Promise<number> => {
      const names = await bar.getByRole("button", { name: /interrupted|failed/ }).allTextContents();
      return names.reduce((sum, text) => sum + Number.parseInt(text, 10), 0);
    };
    await expect(attention(page)).toContainText("3 open");
    await expect.poll(open).toBeGreaterThanOrEqual(3);
    const before = await open();
    await attention(page).getByRole("button", { name: "Mark 3 resolved" }).click();
    await expect(attention(page)).toContainText("0 open · 3 resolved");
    await expect.poll(open).toBe(before - 3);
    await attention(page).getByRole("button", { name: "Show resolved" }).click();
    await attention(page).getByRole("button", { name: "Undo" }).first().click();
    await expect(attention(page)).toContainText("1 open · 2 resolved");
  });
});

test.describe("Shell", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("tree · kind groups, row labels with job ids, roll-ups only while collapsed", async ({
    page,
  }) => {
    await page.goto(PROJECT);
    const tree = page.getByRole("tree", { name: "Explorer" });
    const gen0 = tree.getByRole("treeitem", { name: "peo-gen0", exact: true });
    await expect(gen0.getByRole("img", { name: "Failed" })).toBeVisible();
    await expect(
      tree
        .getByRole("treeitem", { name: "acle", exact: true })
        .getByRole("img", { name: "No runs" }),
    ).toBeVisible();
    await gen0.click();
    const monitors = tree.getByRole("treeitem", { name: /^train-monitor/ });
    await expect(monitors).toContainText("7");
    await monitors.click();
    await expect(tree.getByRole("treeitem", { name: "dp25_n4 · 500k 6852861" })).toBeVisible();
    // An open branch shows its rows' glyphs, not its own roll-up.
    await expect(gen0.locator(":scope > div").getByRole("img", { name: "Failed" })).toHaveCount(0);
  });

  test("rail, tab, breadcrumb and title bar", async ({ page }) => {
    await page.goto(PROJECT);
    const rail = page.getByRole("navigation", { name: /activity|Primary/i });
    const dashboard = rail.getByRole("button", { name: "Dashboard" });
    await expect(dashboard).toHaveAttribute("aria-disabled", "true");
    await expect(rail.getByRole("button", { name: "Help" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(
      "distil-mace-les",
    );
    await expect(page.getByRole("combobox", { name: "Go to" })).toHaveAttribute(
      "placeholder",
      /^Go to…\s+(Ctrl|Command) K$/,
    );
    await page.goto("/runs");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Workspace");
  });
});

test("Long run names stay inside the first column at 150% text on a narrow screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 850 });
  await page.addInitScript(() => localStorage.setItem("molab.ui.text-scale", "largest"));
  await page.goto("/projects/protein-folding");
  const table = page.getByRole("table", { name: "In flight" });
  const cell = table.getByRole("cell").first();
  await expect(cell).toContainText("batch_size");
  expect(await cell.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const bar = page.locator('[data-shell-region="statusbar"]');
  const status = await bounds(bar.getByRole("status"));
  const running = await bounds(bar.getByRole("button", { name: /running: show in Runs/ }));
  expect(status.right).toBeLessThanOrEqual(running.left);
  expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
