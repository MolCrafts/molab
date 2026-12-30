import { expect, type Page, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";

const appearance = "/settings/appearance";
const provider = (page: Page) => page.locator("#root .fui-FluentProvider");

test("C2.1 C2.3 C3.7 one workbench provider follows the system until a color theme is chosen", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(appearance);
  const color = page.getByRole("combobox", { name: "Theme" });
  await expect(provider(page)).toHaveCount(1);
  await expect(color).toHaveText("System");
  const background = () => provider(page).evaluate((el) => getComputedStyle(el).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(color).toHaveText("System");
  await expect.poll(background).not.toBe(light);
  await expect(page.locator("body")).toHaveCSS("background-color", await background());
  await color.click();
  await page.getByRole("option", { name: "Light" }).click();
  await expect.poll(background).toBe(light);
  await expect(page.locator("body")).toHaveCSS("background-color", light);
  await page.reload();
  await expect(color).toHaveText("Light");
  await expect.poll(background).toBe(light);
});

test("C4.3 C5.1 C8.2 C8.3 Appearance values can be chosen by keyboard at every text size", async ({
  page,
}) => {
  await page.goto(appearance);
  const color = page.getByRole("combobox", { name: "Theme" });
  await color.focus();
  await color.press("Enter");
  await color.press("End");
  await color.press("Enter");
  await expect(color).toHaveText("Dark");
  await expect(color).toBeFocused();
  await page.keyboard.press("Tab");
  const size = page.getByRole("combobox", { name: "Text size" });
  await expect(size).toBeFocused();
  for (const [index, percent] of [100, 112.5, 125, 137.5, 150].entries()) {
    await size.press("Enter");
    await size.press("Home");
    for (let i = 0; i < index; i++) await size.press("ArrowDown");
    await size.press("Enter");
    await expect(size).toContainText(`${percent}\u202f%`);
    await expect(size).toBeFocused();
    expect(
      await size.evaluate(
        (el) =>
          el.hasAttribute("data-fui-focus-visible") ||
          getComputedStyle(el, "::after").borderStyle !== "none",
      ),
    ).toBe(true);
    await expect
      .poll(() =>
        provider(page).evaluate((el) =>
          getComputedStyle(el).getPropertyValue("--fontSizeBase300").trim(),
        ),
      )
      .toBe(`${(14 * percent) / 100}px`);
  }
  // A 640 CSS pixel viewport gives the reflow width of a 1280px window at 200%.
  await page.setViewportSize({ width: 640, height: 425 });
  await expect(size).toBeInViewport();
  expect(
    await page
      .getByRole("region", { name: "Appearance" })
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await size.press("Enter");
  await size.press("Escape");
  await expect(size).toBeFocused();
});

test("C8.2 the side bar resizes by keyboard and restores after reload", async ({ page }) => {
  await page.goto(appearance);
  const sidebar = page.getByRole("separator", { name: "Resize side bar" });
  const width = () => sidebar.getAttribute("aria-valuenow");
  const initialWidth = await width();
  await sidebar.focus();
  await sidebar.press("ArrowRight");
  await expect.poll(width).not.toBe(initialWidth);
  const resizedWidth = await width();
  // The Pinned dock went with the Compare page: the side bar holds one explorer.
  await expect(page.getByRole("button", { name: "Pinned", exact: true })).toHaveCount(0);
  await page.reload();
  await expect.poll(width).toBe(resizedWidth);
});

test("C8.3 cancelling a destructive confirmation returns focus to Cancel run", async ({ page }) => {
  await page.goto("/projects/protein-folding/experiments/exp-001/runs/run-002");
  const stop = page.getByRole("button", { name: "Cancel", exact: true });
  await stop.press("Enter");
  const dialog = page.getByRole("alertdialog", { name: /^Cancel / });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep running" }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect(stop).toBeFocused();
});

for (const theme of ["light", "dark"] as const) {
  for (const [screen, path] of [
    ["shell", "/projects"],
    ["settings", appearance],
  ]) {
    test(`C8.1 ${screen} passes WCAG 2.1 AA in ${theme}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await expect(page.getByRole("main", { name: "Editor" })).toBeVisible();
      if (screen === "settings")
        await expect(page.getByRole("combobox", { name: "Text size" })).toBeVisible();
      if (screen === "shell")
        await expect(
          page.getByRole("treeitem", { name: "Protein Folding", exact: true }),
        ).toBeVisible();
      expect(await accessibilityViolations(page)).toEqual([]);
      const screenshot = testInfo.outputPath(`${screen}-${theme}.png`);
      await page.screenshot({ path: screenshot });
      await testInfo.attach(`${screen}-${theme}`, {
        path: screenshot,
        contentType: "image/png",
      });
    });
  }
}

test("L00 C5.1 open editors sit side by side, each on its own page, and the URL follows the one in front", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/runs");
  const editors = page.getByRole("region", { name: "Open editors" });
  const runs = editors.getByRole("table", { name: "Runs" });
  await expect(runs).toBeVisible();
  await page.goto(appearance);
  const theme = editors.getByRole("combobox", { name: "Theme" });
  await expect(theme).toBeVisible();
  // Ctrl+Shift+ArrowRight moves the editor in front into a pane beside the other.
  await editors.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("Control+Shift+ArrowRight");
  const panes = editors.getByRole("group");
  await expect(panes).toHaveCount(2);
  await expect(runs).toBeVisible();
  await expect(theme).toBeVisible();
  const [left, right] = [await panes.nth(0).boundingBox(), await panes.nth(1).boundingBox()];
  expect(right?.x).toBeGreaterThanOrEqual((left?.x ?? 0) + (left?.width ?? 0) - 1);
  // Each tab keeps its own page, and bringing one forward moves the URL to it.
  await panes.nth(0).getByRole("tab").click();
  await expect(page).toHaveURL(/\/runs$/);
  await expect(theme).toBeVisible();
  await panes.nth(1).getByRole("tab").click();
  await expect(page).toHaveURL(new RegExp(`${appearance}$`));
  await expect(runs).toBeVisible();
});

test("L06 L00 unsaved edits stay open behind another editor, and closing their tab asks first", async ({
  page,
}) => {
  await page.goto("/projects/protein-folding/experiments/exp-001/workflow");
  const editors = page.getByRole("region", { name: "Open editors" });
  const workflow = page.getByRole("toolbar", { name: "Workflow" });
  await workflow.getByRole("button", { name: "Edit", exact: true }).click();
  await workflow.getByRole("button", { name: "Source", exact: true }).click();
  const source = editors.getByRole("textbox", { name: "Editor content" });
  await source.focus();
  await source.press("Control+Home");
  await page.keyboard.insertText("tasks: ");
  const edited = editors.getByRole("tab", { name: /, unsaved changes$/ });
  await expect(edited).toBeVisible();
  // Another editor comes forward without a prompt; the edits wait behind it.
  await page
    .getByRole("navigation", { name: "Activity bar" })
    .getByRole("button", { name: "Runs", exact: true })
    .click();
  await expect(editors.getByRole("table", { name: "Runs" })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await edited.click();
  await expect(editors.locator(".monaco-editor .view-lines")).toContainText("tasks:");
  // Closing the tab asks; Keep leaves it open, Discard closes it.
  const close = editors.getByRole("button", {
    name: "Close AlphaFold Baseline, unsaved changes",
    exact: true,
  });
  await close.click();
  const ask = page.getByRole("alertdialog", { name: "Close with unsaved changes?" });
  await ask.getByRole("button", { name: "Keep" }).click();
  await expect(edited).toBeVisible();
  await close.click();
  await ask.getByRole("button", { name: "Discard" }).click();
  await expect(edited).toHaveCount(0);
  await expect(editors.getByRole("table", { name: "Runs" })).toBeVisible();
});

test("L00 L06 ⌘S saves only the editor in front, and an edit keeps its preview tab", async ({
  page,
}) => {
  await page.goto("/projects");
  const editors = page.getByRole("region", { name: "Open editors" });
  const explorer = page.getByTestId("explorer");
  await explorer
    .getByRole("treeitem", { name: "Protein Folding", exact: true })
    .press("ArrowRight");
  // A single click opens the experiment in the italic preview tab.
  await explorer.getByRole("treeitem", { name: "AlphaFold Baseline", exact: true }).click();
  await expect(
    editors.getByRole("tab", { name: "AlphaFold Baseline, preview", exact: true }),
  ).toBeVisible();
  await editors.getByRole("tab", { name: /^Workflow/ }).click();
  const workflow = page.getByRole("toolbar", { name: "Workflow" });
  await workflow.getByRole("button", { name: "Edit", exact: true }).click();
  await workflow.getByRole("button", { name: "Source", exact: true }).click();
  const source = editors.getByRole("textbox", { name: "Editor content" });
  await source.focus();
  await source.press("ControlOrMeta+Home");
  // Leading whitespace: the source stays valid, so a save would succeed.
  await page.keyboard.insertText(" ");
  // The edit keeps the tab: it is no longer the preview a click elsewhere replaces.
  const edited = editors.getByRole("tab", {
    name: "AlphaFold Baseline, unsaved changes",
    exact: true,
  });
  await expect(edited).toBeVisible();
  await page
    .getByRole("navigation", { name: "Activity bar" })
    .getByRole("button", { name: "Runs", exact: true })
    .click();
  await expect(editors.getByRole("table", { name: "Runs" })).toBeVisible();
  // ⌘S with the Runs editor in front leaves the workflow's edits unsaved.
  await page.keyboard.press("ControlOrMeta+s");
  await expect(edited).toBeVisible();
  // In front, ⌘S saves them.
  await edited.click();
  await expect(edited).toHaveAttribute("aria-selected", "true");
  await source.focus();
  // Exercise an embedded editor that consumes the shortcut before it bubbles.
  await source.evaluate((element) => {
    element.addEventListener("keydown", (event) => event.stopPropagation());
  });
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().endsWith("/workflow"),
  );
  await page.keyboard.press("ControlOrMeta+s");
  expect((await saved).ok()).toBe(true);
  await expect(editors.getByRole("tab", { name: "AlphaFold Baseline", exact: true })).toBeVisible();
});
