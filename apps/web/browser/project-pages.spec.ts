import { expect, type Page, test } from "@playwright/test";

import { bounds } from "./bounds";

// The lab project the mocks carry (mocks/db/distil.ts): its real runs, anchored to now.
const PROJECT = "/projects/01a274ba-c39c-7ec2-9020-b6aaf6accf28";

const attention = (page: Page) =>
  page.getByTestId("editor").getByRole("region", { name: "Needs attention" });

for (const theme of ["light", "dark"] as const) {
  test.describe(`Project pages, ${theme}`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, colorScheme: theme });

    test("p-ov · the overview reads the run statuses, the open set and each experiment", async ({
      page,
    }) => {
      await page.goto(PROJECT);
      await expect(page.getByRole("tablist", { name: "Views" }).getByRole("tab")).toHaveCount(6);
      for (const [index, name] of [
        "Overview",
        "Experiments",
        "Metrics",
        "Knowledge",
        "Assets",
        "Knowledge Map",
      ].entries())
        await expect(
          page.getByRole("tablist", { name: "Views" }).getByRole("tab").nth(index),
        ).toHaveAccessibleName(name);
      await expect(page.getByRole("heading", { level: 1, name: "distil-mace-les" })).toBeVisible();
      await expect(
        page
          .getByRole("figure", { name: "Status" })
          .getByRole("option", { name: "Succeeded, 18." }),
      ).toBeAttached();
      await expect(attention(page)).toContainText("1 ended with an error");
      await expect(attention(page)).toContainText("2 lost their process");
      const experiments = page.getByRole("region", { name: "Experiments" });
      await expect(experiments.locator("tbody tr")).toHaveCount(8);
      await expect(experiments.getByText("No runs yet")).toHaveCount(3);
      // The status bar counts the open set, workspace-wide.
      const bar = page.locator('[data-shell-region="statusbar"]');
      await expect(bar.getByRole("button", { name: /\d+ interrupted/ })).toBeVisible();
      await expect(bar.getByRole("button", { name: /\d+ failed/ })).toBeVisible();
    });

    test("p-exp · experiments filter by name and by the status of their runs", async ({ page }) => {
      await page.goto(`${PROJECT}/experiments`);
      const rows = page.getByRole("table", { name: "Experiments" }).locator("tbody tr");
      await expect(rows).toHaveCount(8);
      await page.getByRole("button", { name: "Failed, 1" }).click();
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText("peo-gen0");
      await page.getByRole("button", { name: "Failed, 1" }).click();
      await page.getByRole("searchbox", { name: "Filter experiments" }).fill("peo-");
      await expect(rows).toHaveCount(3);
    });
  });
}

test.describe("Project overview · resolve", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("st-resolve2 · resolving a problem clears it here and in the status bar", async ({
    page,
  }) => {
    await page.goto(PROJECT);
    const interrupted = page
      .locator('[data-shell-region="statusbar"]')
      .getByRole("button", { name: /interrupted/ });
    await expect(attention(page)).toContainText("2 lost their process");
    await expect(interrupted).toHaveText("3 interrupted");
    await attention(page).getByRole("button", { name: "Mark resolved" }).nth(1).click();
    await expect(attention(page)).not.toContainText("lost their process");
    await expect(attention(page)).toContainText("1 ended with an error");
    await expect(interrupted).toHaveText("1 interrupted");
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

  test("rail, open tab and title bar", async ({ page }) => {
    await page.goto(PROJECT);
    const rail = page.getByRole("navigation", { name: /activity|Primary/i });
    const dashboard = rail.getByRole("button", { name: "Dashboard" });
    await expect(dashboard).toBeEnabled();
    await expect(rail.getByRole("button", { name: "Help" })).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Open editors" })
        .getByRole("tab", { selected: true })
        .first(),
    ).toHaveText("distil-mace-les");
    await expect(page.getByRole("combobox", { name: "Go to" })).toHaveAttribute(
      "placeholder",
      /^Go to…\s+(Ctrl|Command) K$/,
    );
  });
});

test("The overview and status bar stay inside a narrow screen at 150% text", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 850 });
  await page.addInitScript(() => localStorage.setItem("molab.ui.text-scale", "largest"));
  await page.goto("/projects/protein-folding");
  const overview = page.getByRole("tabpanel", { name: "overview" });
  await expect(overview.getByText("AlphaFold Baseline").first()).toBeVisible();
  expect(await overview.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const bar = page.locator('[data-shell-region="statusbar"]');
  const status = await bounds(bar.getByRole("status"));
  const running = await bounds(bar.getByRole("button", { name: /running: show in Runs/ }));
  expect(status.right).toBeLessThanOrEqual(running.left);
  expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
