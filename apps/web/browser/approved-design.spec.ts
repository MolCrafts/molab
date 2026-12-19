import { expect, test } from "@playwright/test";

import { bounds } from "./bounds";

for (const [width, height, theme] of [
  [1440, 900, "light"],
  [2560, 1291, "dark"],
] as const) {
  test.describe(`Approved frames at ${width}px`, () => {
    test.use({ viewport: { width, height }, colorScheme: theme });
    test("Decision A · Frames 01 and 11 · C4.4 C5.8 · bar geometry, search and theme commands", async ({
      page,
    }) => {
      await page.goto("/projects/protein-folding");
      const bar = page.getByRole("banner");
      const mark = bar.getByRole("img", { name: "MolAb", exact: true });
      await expect(mark).toHaveAttribute("title", "MolAb");
      await expect(bar.getByText("MolAb", { exact: true })).toHaveCount(0);
      const input = bar.getByRole("combobox", { name: "Go to" });
      const themeButton = bar.getByRole("button", { name: "Theme", exact: true });
      const toggle = bar.getByRole("button", { name: /Toggle side bar/ });
      const rect = await bar.boundingBox();
      expect(rect?.height).toBe(40);
      const search = await bounds(input);
      const underline = await input.locator("..").evaluate((field) => {
        const border = getComputedStyle(field);
        return [border.borderTopWidth, border.borderLeftWidth, border.borderBottomWidth];
      });
      expect(underline).toEqual(["0px", "0px", "1px"]);
      const command = await bounds(themeButton);
      expect(search.x + search.width).toBeLessThan(command.x);
      expect(command.x + command.width).toBeLessThanOrEqual((await bounds(toggle)).x);
      for (const button of await bar.getByRole("toolbar").getByRole("button").all()) {
        await expect(button).toHaveAccessibleName(/.+/);
        await button.hover();
        await expect(page.getByRole("tooltip")).toBeVisible();
      }
      await themeButton.click();
      await expect(page.getByRole("menuitemradio")).toHaveText(["System", "Light", "Dark"]);
    });
    test("Frames 01 and 11 · C4.5 · gauges and charts use the project frame", async ({ page }) => {
      await page.goto("/projects/protein-folding");
      const gauge = page.getByRole("region", { name: "Project gauges" });
      const chart = page.getByRole("heading", { name: "Outcome by experiment" });
      await expect(chart).toBeVisible();
      const instruments = await gauge.locator(":scope > *").evaluateAll((cells) =>
        cells.map((cell) => ({
          width: cell.getBoundingClientRect().width,
          left: cell.children[0].getBoundingClientRect().left - cell.getBoundingClientRect().left,
        })),
      );
      expect(instruments).toHaveLength(3);
      for (const cell of instruments) {
        expect(Math.abs(cell.width - instruments[0].width)).toBeLessThan(1);
        expect(Math.abs(cell.left - instruments[0].left)).toBeLessThanOrEqual(1);
      }
      const failed = page.getByRole("img", { name: "Failed", exact: true }).first();
      await expect(failed).toBeVisible();
      const icon = await bounds(failed);
      expect(icon.width).toBe(16);
      expect(icon.height).toBe(16);
      const tracks = page.getByRole("img", { name: / to .*median / });
      await expect(tracks.first()).toBeVisible();
      const ranges = await tracks.evaluateAll((tracks) =>
        tracks.map((track) => ({
          width: track.getBoundingClientRect().width,
          interval: track.children[0].getBoundingClientRect().toJSON(),
          median: track.children[1].getBoundingClientRect().toJSON(),
        })),
      );
      expect(ranges).toHaveLength(2);
      const alpha = tracks.and(page.getByRole("img", { name: /^AlphaFold Baseline:/ }));
      const structure = tracks.and(page.getByRole("img", { name: /^Structure Sweep:/ }));
      await expect(alpha).toHaveAccessibleName(/median 48m$/);
      await expect(structure).toHaveAccessibleName(/median 52m$/);
      const alphaBand = await bounds(alpha.locator(":scope > :first-child"));
      const alphaMarker = await bounds(alpha.locator(":scope > :last-child"));
      const structureMarker = await bounds(structure.locator(":scope > :last-child"));
      expect(alphaBand.width).toBeGreaterThan(alphaMarker.width);
      expect(alphaMarker.x + alphaMarker.width / 2).toBeCloseTo(
        alphaBand.x + alphaBand.width / 2,
        0,
      );
      expect(structureMarker.x).toBeGreaterThan(alphaBand.x + alphaBand.width);
      for (const range of ranges) {
        expect(range.width).toBeCloseTo(ranges[0].width, 0);
        const middle = range.median.x + range.median.width / 2;
        expect(middle).toBeGreaterThanOrEqual(range.interval.left - 1);
        expect(middle).toBeLessThanOrEqual(range.interval.right + 1);
        expect(range.median.height).toBeGreaterThan(range.interval.height);
      }
      const heading = await chart.elementHandle();
      if (!heading) throw new Error("Missing experiment chart heading");
      const [a, b] = await gauge.evaluate(
        (element, heading) =>
          [element, heading].map((node) => node.getBoundingClientRect().toJSON()),
        heading,
      );
      if (width === 2560) {
        expect(b.x - a.x - a.width).toBeCloseTo(64, 0);
        expect(a.width).toBeGreaterThan(1000);
        expect(a.width).toBeLessThanOrEqual(1056);
      } else {
        expect(b.y).toBeGreaterThan(a.y + a.height);
      }
    });
    test("Frame 08 · Go to opens below its field and shows the location of each document", async ({
      page,
    }) => {
      await page.goto("/projects/protein-folding");
      const field = page.getByRole("combobox", { name: "Go to" });
      await field.click();
      const list = page.getByRole("region", { name: "Go to" });
      const entry = list.getByRole("option", { name: /Integrator energy conservation/ });
      await expect(entry).toBeVisible();
      await expect(entry).toContainText(/›/);
      const query = await field.boundingBox();
      const results = await list.boundingBox();
      if (!query || !results) throw new Error("Missing Go to field or results");
      expect(query.x).toBeGreaterThanOrEqual(results.x);
      expect(query.x + query.width).toBeLessThanOrEqual(results.x + results.width);
      expect(results.y).toBeGreaterThan(query.y);
    });
    test("Frame 03 · C5.1 C5.5 · columns and density change the results table", async ({
      page,
    }) => {
      await page.goto("/projects/protein-folding/experiments/exp-001/runs");
      const table = page.getByRole("table", { name: "Runs" });
      const row = table.getByRole("row").nth(1);
      const font = (element: Element) => getComputedStyle(element).fontFamily;
      const readingFace = await table.evaluate(font);
      await expect(row.getByRole("cell", { name: /^run-\d+$/ })).toHaveCSS(
        "font-variant-numeric",
        "tabular-nums",
      );
      expect(
        await row.getByRole("cell", { name: /^batch_size.*learning_rate/ }).evaluate(font),
      ).toBe(readingFace);
      expect(
        await table
          .getByRole("columnheader", { name: "batch_size" })
          .getByText("batch_size")
          .evaluate(font),
      ).not.toBe(readingFace);
      const initial = (await bounds(row)).height;
      await page.getByRole("button", { name: "Compact rows" }).click();
      expect((await bounds(row)).height).toBeLessThan(initial);
      await page.getByRole("button", { name: "Columns", exact: true }).click();
      await page.getByRole("menuitemcheckbox", { name: "batch_size" }).click();
      await expect(table.getByRole("columnheader", { name: /batch_size/ })).toHaveCount(0);
    });
  });
}

test("Frame 03, narrow · C5.3 C5.8 · views that do not fit stay named under More views", async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 900 });
  await page.goto("/projects/protein-folding/experiments/exp-001/runs");
  const views = page.getByRole("tablist", { name: "Views" });
  await expect(views.getByRole("tab", { name: /^Runs/ })).toBeVisible();
  const more = views.getByRole("button", { name: "More views", exact: true });
  await more.hover();
  await expect(page.getByRole("tooltip")).toHaveText("More views");
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await more.focus();
  await expect(page.getByRole("tooltip")).toHaveText("More views");
  const shown = await views.getByRole("tab").count();
  const every = await views.getByRole("tab", { includeHidden: true }).count();
  await more.click();
  const items = page.getByRole("menu").getByRole("menuitem");
  await expect(items).toHaveCount(every - shown);
  for (const name of await items.allInnerTexts()) {
    const tab = views.getByRole("tab", { name: new RegExp(`^${name}`), includeHidden: true });
    await expect(tab).toHaveCount(1);
    await expect(tab).toBeHidden();
  }
});

test("Frames 01, 03, 04 and 07 · C5.8 C8.2 · document icon commands have names, tooltips and pointer targets", async ({
  page,
}) => {
  for (const url of [
    "/projects/protein-folding",
    "/projects/protein-folding/experiments/exp-001/runs",
    "/projects/protein-folding/experiments/exp-001/runs/run-001",
    "/",
  ]) {
    await page.goto(url);
    const commands = page.getByRole("toolbar", { name: "Document commands" });
    await expect(commands.getByRole("button", { name: "More actions" })).toBeVisible();
    for (const button of await commands.getByRole("button").all()) {
      await expect(button).toHaveAccessibleName(/.+/);
      const box = await button.boundingBox();
      if (!box) throw new Error("Missing command");
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
      await button.hover();
      await expect(page.getByRole("tooltip")).toBeVisible();
    }
  }
});

test("C4.3 C8.2 · the compact run editor keeps its view overflow reachable below the bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 250, height: 900 });
  await page.goto("/projects/protein-folding/experiments/exp-001/runs/run-001");
  const bar = page.getByRole("banner");
  await expect(bar).toBeInViewport();
  expect((await bounds(bar)).height).toBe(40);
  const more = page.getByRole("button", { name: /more views/i });
  await expect(more).toBeInViewport();
  await more.click();
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toBeInViewport();
});
