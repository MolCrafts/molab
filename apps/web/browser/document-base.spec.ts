import { webDarkTheme, webLightTheme } from "@fluentui/react-components";
import { expect, test } from "@playwright/test";

for (const { colorScheme, width, height } of [
  { colorScheme: "light", width: 1440, height: 900 },
  { colorScheme: "dark", width: 2560, height: 1291 },
] as const) {
  test(`C3.7 the ${colorScheme} document, dialog, activity selector and first steps at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const group = page.getByRole("group", { name: "Activity window" });
    await expect(group).toBeVisible();
    await expect(group).toHaveCSS("border-style", "none");
    await expect(group).toHaveCSS("padding", "0px");
    const selectorStart = await group.evaluate((el) => el.getBoundingClientRect().left);
    expect((await group.getByRole("button").first().boundingBox())?.x).toBe(selectorStart);

    const root = page.locator("#root > .fui-FluentProvider");
    const theme = await root.evaluate((el) => {
      const css = getComputedStyle(el);
      return { font: css.fontFamily, color: css.color, background: css.backgroundColor };
    });
    expect(theme.font).toContain("Segoe UI");
    const fluent = colorScheme === "dark" ? webDarkTheme : webLightTheme;
    const rgb = (hex: string) =>
      `rgb(${hex
        .slice(1)
        .match(/../g)
        ?.map((pair) => Number.parseInt(pair, 16))
        .join(", ")})`;
    expect(theme.background).toBe(rgb(fluent.colorNeutralBackground1));
    expect(theme.color).toBe(rgb(fluent.colorNeutralForeground1));
    const body = page.locator("body");
    await expect(body).toHaveCSS("font-family", theme.font);
    await expect(body).toHaveCSS("color", theme.color);
    await expect(body).toHaveCSS("background-color", theme.background);
    const defaults = await body.evaluate((body) => {
      const probe = document.createElement("div");
      probe.innerHTML =
        "<ol><li>one</li></ol><ul><li>two</li></ul><menu><li>three</li></menu><fieldset></fieldset><dl><dd>unit</dd></dl><h2>Distance</h2><p>Value</p>";
      body.append(probe);
      const css = (tag: string) => getComputedStyle(probe.querySelectorAll(tag)[0]);
      const result = {
        lists: ["ol", "ul", "menu"].map((tag) => [
          css(`${tag} li`).listStyleType,
          css(tag).margin,
          css(tag).paddingInlineStart,
        ]),
        fieldset: [css("fieldset").borderStyle, css("fieldset").padding, css("fieldset").margin],
        dd: css("dd").marginInlineStart,
        heading: [css("h2").margin, css("h2").font === getComputedStyle(probe).font],
        paragraph: css("p").margin,
      };
      probe.remove();
      return result;
    });
    expect(defaults).toEqual({
      lists: Array.from({ length: 3 }, () => ["none", "0px", "0px"]),
      fieldset: ["none", "0px", "0px"],
      dd: "0px",
      heading: ["0px", true],
      paragraph: "0px",
    });

    await page.goto("/projects");
    // The side bar's opener: the Dashboard tab stays open in the editor beside it.
    const opener = page
      .getByTestId("explorer")
      .getByRole("button", { name: "New project", exact: true });
    await page.getByRole("treeitem", { name: "Protein Folding", exact: true }).waitFor();
    const openerFont = await opener.evaluate((el) => getComputedStyle(el).fontFamily);
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "New project" });
    await expect(dialog.locator("label").filter({ hasText: "Name" })).toHaveCSS(
      "font-family",
      openerFont,
    );
    await expect(dialog).toHaveCSS("color", theme.color);
    await dialog.getByRole("textbox", { name: "Name" }).fill("Spectroscopy");
    await dialog.getByRole("button", { name: "Create project" }).click();
    await page.getByRole("treeitem", { name: "Spectroscopy", exact: true }).press("Enter");
    // States board, "Project · no experiments": what to do, the command, one action.
    const heading = page.getByRole("heading", { name: "No experiments yet" });
    await expect(heading).toBeVisible();
    const empty = heading.locator("..");
    await expect(empty.getByRole("button", { name: "New experiment" })).toBeVisible();
    await expect(empty.getByText("molab experiment create NAME -p Spectroscopy")).toBeVisible();
    await expect(empty.locator(".fui-Badge")).toHaveCount(0);
  });
}

test("C3.7 Markdown keeps its heading hierarchy and list markers in the file preview", async ({
  page,
}) => {
  await page.goto("/workspace?file=%2FREADME.md&fileKind=markdown");
  const source = page.getByRole("textbox", { name: "Editor content" });
  await source.focus();
  // Monaco binds "end of document" to Cmd+Down on Apple keyboards and Ctrl+End elsewhere.
  const apple = await page.evaluate(() => /mac|iphone|ipad/i.test(navigator.platform));
  await source.press(apple ? "Meta+ArrowDown" : "Control+End");
  await page.keyboard.insertText("\n\n- Spectrometer\n\n1. Calibrate");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const heading = page.getByRole("heading", { name: "Molab Workspace" });
  const pointSize = await heading.evaluate((el) =>
    Number.parseFloat(getComputedStyle(el).fontSize),
  );
  const size = await page
    .getByText("This is a mock workspace for development and testing.", { exact: true })
    .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  expect(pointSize).toBeGreaterThan(size);
  const items = page.getByRole("listitem");
  await expect(items.filter({ hasText: "Spectrometer" })).toHaveCSS("list-style-type", "disc");
  await expect(items.filter({ hasText: "Calibrate" })).toHaveCSS("list-style-type", "decimal");
});
