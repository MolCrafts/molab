import { expect, type Page, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";

/** The rows of the workspace Runs table with the experiment each belongs to. */
const runRows = async (page: Page) => {
  const table = page.getByRole("table", { name: "Runs" });
  await expect(table.locator("tbody tr").first()).toBeVisible();
  const heads = await table.getByRole("columnheader").allTextContents();
  // Two projects can each have an experiment of one name.
  const scope = [heads.indexOf("Experiment"), heads.indexOf("Project")];
  return table.locator("tbody tr").evaluateAll(
    (rows, columns) =>
      rows.map((row, index) => ({
        index,
        experiment: columns.map((column) => row.children[column]?.textContent).join(" / "),
      })),
    scope,
  );
};

const tick = (page: Page, index: number) =>
  page
    .getByRole("table", { name: "Runs" })
    .locator("tbody tr")
    .nth(index)
    .getByRole("checkbox")
    .check();

test.describe("Workspace › Runs (Figma 207:2187)", () => {
  test("a tall facet list scrolls in the sidebar; the status bar stays whole", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/runs");
    await expect(page.getByRole("region", { name: "Experiment" })).toBeVisible();
    const box = await page.locator('[data-shell-region="statusbar"]').boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(20);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(900);
  });

  test("facets, filter and the columns the page names", async ({ page }) => {
    await page.goto("/runs");
    await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
    for (const facet of ["Project", "Status", "Experiment"])
      await expect(page.getByRole("region", { name: facet })).toBeVisible();
    const table = page.getByRole("table", { name: "Runs" });
    await expect(table.getByRole("columnheader")).toHaveText([
      "",
      "Run",
      "Status",
      "Experiment",
      "Project",
      "Attempts",
      "Duration",
      "Started",
      "",
    ]);
    const all = await table.locator("tbody tr").count();
    await page.getByRole("searchbox", { name: "Filter runs" }).fill("Catalyst");
    await page.getByRole("searchbox", { name: "Filter runs" }).press("Enter");
    await expect.poll(() => table.locator("tbody tr").count()).toBeLessThan(all);
    await page.getByRole("button", { name: "Columns" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Target" }).click();
    await page.keyboard.press("Escape");
    await expect(table.getByRole("columnheader", { name: "Target" })).toBeVisible();
  });

  test("ticked runs of one experiment open its Metrics", async ({ page }) => {
    // Few enough rows that none scrolls below the fixed header, where contrast cannot be read.
    await page.goto("/runs?q=AlphaFold%20Baseline");
    const rows = await runRows(page);
    expect(rows).toHaveLength(4);
    for (const row of rows.slice(0, 2)) await tick(page, row.index);
    await expect(page.getByText("2 selected")).toBeVisible();
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      expect(await accessibilityViolations(page)).toEqual([]);
    }
    await page.getByRole("button", { name: "Open in Metrics" }).click();
    await expect(page).toHaveURL(/\/experiments\/[^/]+\/metrics\?compare=[^&]+(%2C|,)/);
  });

  test("runs of two experiments cannot open in Metrics together", async ({ page }) => {
    await page.goto("/runs");
    const rows = await runRows(page);
    const other = rows.find((row) => row.experiment !== rows[0].experiment);
    expect(other).toBeTruthy();
    await tick(page, rows[0].index);
    await tick(page, other?.index ?? 0);
    await expect(page.getByRole("button", { name: "Open in Metrics" })).toBeDisabled();
    await page.getByRole("button", { name: "2 selected" }).click();
    await expect(page.getByText("2 selected")).toHaveCount(0);
  });

  test("a row's ⋯ menu", async ({ page }) => {
    await page.goto("/runs");
    await page
      .getByRole("button", { name: /^Actions for / })
      .first()
      .click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Open run",
      "Open in Metrics",
      "Copy job id",
      "Copy run path",
      /^Delete run/,
    ]);
  });

  test("Runs · while rows load the page does not say there are none", async ({ page }) => {
    // Hold the workspace runs request until the test lets it through.
    await page.addInitScript(() => {
      const fetch = window.fetch.bind(window);
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      Object.assign(window, { releaseRuns: () => release() });
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (url.pathname.endsWith("/workspace/runs")) await held;
        return fetch(input, init);
      };
    });
    await page.goto("/runs");
    await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^No run/ })).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { releaseRuns: () => void }).releaseRuns());
    await expect(page.getByRole("table", { name: "Runs" })).toBeVisible();
  });
});

test.describe("Workspace › Knowledge (Figma 208:2921)", () => {
  test("All documents pins the Goal; the editor offers Open Goal", async ({ page }) => {
    await page.goto("/knowledge");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(
      /^Workspace.*Knowledge$/,
    );
    await expect(page.getByRole("searchbox", { name: "Find a document" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible();
    await expect(page.getByText("All documents", { exact: true })).toBeVisible();
    const goal = page.getByRole("treeitem", { name: /^goal\.md/ });
    await expect(goal).toContainText("Goal");
    await expect(goal.getByLabel("Pinned")).toBeVisible();
    await expect(page.getByRole("heading", { name: "No document open" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New document" })).toBeVisible();
    await page.getByRole("button", { name: "Open Goal" }).click();
    await expect(page).toHaveURL(/goal\.md/);
  });
});

test.describe("Workspace › Settings (Figma 208:3090)", () => {
  test("categories with counts and the Appearance copy", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(
      /^Workspace.*Settings$/,
    );
    await expect(page.getByRole("searchbox", { name: "Search settings" })).toHaveAttribute(
      "placeholder",
      "Search settings",
    );
    const nav = page.getByLabel("Settings categories");
    // The built-in categories come first; plugin sections follow them.
    const categories = [
      "Appearance",
      /^Remote workspaces\s*\d+$/,
      /^Compute targets\s*\d+$/,
      "History",
      /^Plugins\s*\d+$/,
    ];
    for (const [index, text] of categories.entries())
      await expect(nav.getByRole("button").nth(index)).toHaveText(text);
    await expect(
      page.getByText("System follows your operating system: light or dark."),
    ).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Text size" })).toHaveText(
      "Compact · 100\u202f%",
    );
  });
});
