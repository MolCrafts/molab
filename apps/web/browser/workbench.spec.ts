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
    await expect(size).toContainText(`${percent}%`);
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

test("C8.2 the nested split resizes by keyboard, folds, reopens and restores after reload", async ({
  page,
}) => {
  await page.goto(appearance);
  const sidebar = page.getByRole("separator", { name: "Resize side bar" });
  const width = () => sidebar.getAttribute("aria-valuenow");
  const initialWidth = await width();
  await sidebar.focus();
  await sidebar.press("ArrowRight");
  await expect.poll(width).not.toBe(initialWidth);
  const resizedWidth = await width();
  const pinned = page.getByRole("button", { name: "Pinned", exact: true });
  await pinned.press("Enter");
  const divider = page.getByRole("separator", { name: "Resize pinned items" });
  const height = () => divider.getAttribute("aria-valuenow");
  const initialHeight = await height();
  await divider.press("ArrowUp");
  await expect.poll(height).not.toBe(initialHeight);
  const resizedHeight = await height();
  await pinned.press("Enter");
  await expect(divider).toBeDisabled();
  await pinned.press("Enter");
  await expect.poll(height).toBe(resizedHeight);
  await page.reload();
  await expect.poll(width).toBe(resizedWidth);
  await expect.poll(height).toBe(resizedHeight);
});

test("C8.3 cancelling a destructive confirmation returns focus to Cancel run", async ({ page }) => {
  await page.goto("/projects/protein-folding/experiments/exp-001/runs/run-002");
  const stop = page.getByRole("button", { name: "Cancel run…" });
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
