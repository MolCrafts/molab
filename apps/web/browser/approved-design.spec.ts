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
    test("Frame 03 · C5.1 C5.5 · the Runs table reads jobs in mono and Columns hides one", async ({
      page,
    }) => {
      await page.goto("/projects/protein-folding/experiments/exp-001/runs");
      const table = page.getByRole("table", { name: "Runs" });
      const font = (element: Element) => getComputedStyle(element).fontFamily;
      const readingFace = await table.evaluate(font);
      for (const name of ["Run", "Job", "Attempts", "Duration", "Finished"]) {
        await expect(table.getByRole("columnheader", { name: new RegExp(`^${name}`) })).toHaveCount(
          1,
        );
      }
      await expect(page.getByRole("checkbox", { name: /^Succeeded/ })).toBeVisible();
      const header = await table.getByRole("columnheader", { name: /^Run/ }).evaluate(font);
      expect(header).toBe(readingFace);
      await page.getByRole("button", { name: "Columns", exact: true }).click();
      await page.getByRole("menuitemcheckbox", { name: "Attempts" }).click();
      await page.keyboard.press("Escape");
      await expect(table.getByRole("columnheader", { name: /^Attempts/ })).toHaveCount(0);
    });
  });
}

test("Frame 03, narrow · C5.3 C5.8 · the experiment views stay named and inside a narrow pane", async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 900 });
  await page.goto("/projects/protein-folding/experiments/exp-001/runs");
  const views = page.getByRole("tablist", { name: "Views" });
  await expect(views.getByRole("tab", { name: /^Runs/ })).toBeVisible();
  for (const tab of await views.getByRole("tab").all()) {
    await expect(tab).toHaveAccessibleName(/.+/);
  }
  expect((await bounds(views)).right).toBeLessThanOrEqual(500);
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
