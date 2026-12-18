import { expect, type Page, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";

/** The rows of the workspace Runs table with the experiment each belongs to. */
const runRows = async (page: Page) => {
  const table = page.getByRole("table", { name: "Runs" });
  await expect(table.locator("tbody tr").first()).toBeVisible();
  const experimentColumn = await table
    .getByRole("columnheader")
    .evaluateAll((headers) => headers.findIndex((header) => header.textContent === "Experiment"));
  return table.locator("tbody tr").evaluateAll(
    (rows, column) =>
      rows.map((row) => ({
        label: row.getAttribute("aria-label") ?? "",
        experiment: row.children[column]?.textContent ?? "",
      })),
    experimentColumn,
  );
};

const tick = (page: Page, rowLabel: string) =>
  page
    .getByRole("table", { name: "Runs" })
    .getByRole("row", { name: rowLabel, exact: true })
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

  test("facets, filter, count and the columns the frame names", async ({ page }) => {
    await page.goto("/runs");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(
      /^Workspace.*Runs$/,
    );
    for (const facet of ["Project", "Status", "Experiment", "Finished"])
      await expect(page.getByRole("region", { name: facet })).toBeVisible();
    // Every state, in the canonical order, even at 0.
    const status = page.getByRole("region", { name: "Status" });
    await expect(status.getByRole("checkbox")).toHaveCount(7);
    await expect(status.getByRole("checkbox").first()).toHaveAccessibleName("Running");
    await expect(page.getByRole("radio", { name: "Any time" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Last 24 hours" })).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Filter runs" })).toHaveAttribute(
      "placeholder",
      /^Filter, e\.g\./,
    );
    await expect(page.getByText(/^\d+ runs?$/)).toBeVisible();
    const table = page.getByRole("table", { name: "Runs" });
    await expect(table.getByRole("columnheader")).toHaveText([
      "",
      "Run",
      "Experiment",
      "Attempts",
      "Duration",
      /^Finished/,
      "Actions",
    ]);
    await expect(table.getByRole("columnheader", { name: /^Finished/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await page.getByRole("button", { name: "Columns" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Target" }).click();
    await page.keyboard.press("Escape");
    await expect(table.getByRole("columnheader", { name: "Target" })).toBeVisible();
  });

  test("Compare N in Metrics opens one experiment's Metrics", async ({ page }) => {
    await page.goto("/runs");
    const rows = await runRows(page);
    const experiment = rows.find(
      (row) => rows.filter((other) => other.experiment === row.experiment).length >= 2,
    )?.experiment;
    expect(experiment).toBeTruthy();
    const pair = rows.filter((row) => row.experiment === experiment).slice(0, 2);
    for (const row of pair) await tick(page, row.label);
    await expect(page.getByText("2 selected")).toBeVisible();
    await expect(
      page.getByText(`Both from ${experiment}; Compare opens its Metrics tab`),
    ).toBeVisible();
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      expect(await accessibilityViolations(page)).toEqual([]);
    }
    await page.getByRole("button", { name: "Compare 2 in Metrics" }).click();
    await expect(page).toHaveURL(/\/experiments\/[^/]+\/metrics\?compare=[^&]+(%2C|,)/);
  });

  test("Runs · Compare across experiments is disabled with its reason", async ({ page }) => {
    await page.goto("/runs");
    const rows = await runRows(page);
    const first = rows[0];
    const other = rows.find((row) => row.experiment !== first.experiment);
    expect(other).toBeTruthy();
    await tick(page, first.label);
    await tick(page, other?.label ?? "");
    const compare = page.getByRole("button", { name: "Compare 2 in Metrics" });
    await expect(compare).toBeDisabled();
    await expect(page.getByText(/Keep runs from one experiment\.$/).first()).toBeVisible();
    await page.getByRole("button", { name: "Clear selection" }).click();
    await expect(page.getByText("2 selected")).toHaveCount(0);
  });

  test("a row's ⋯ menu", async ({ page }) => {
    await page.goto("/runs");
    const [row] = await runRows(page);
    const tableRow = page.getByRole("row", { name: row.label, exact: true });
    await tableRow.hover();
    await tableRow.getByRole("button", { name: /^Actions for / }).click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Open run",
      "Open in Metrics",
      "Copy job id",
      "Copy run path",
      /^Delete run/,
    ]);
  });

  test("Runs · loading keeps the header and columns while rows load", async ({ page }) => {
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
    const table = page.getByRole("table", { name: "Runs" });
    await expect(table).toHaveAttribute("aria-busy", "true");
    await expect(table.getByRole("columnheader", { name: "Run", exact: true })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: /^Finished/ })).toBeVisible();
    await expect(page.locator(".fui-Spinner")).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { releaseRuns: () => void }).releaseRuns());
    await expect(table).not.toHaveAttribute("aria-busy", "true");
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
