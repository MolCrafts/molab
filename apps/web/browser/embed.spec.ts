import { expect, test } from "@playwright/test";

const path = "/projects/protein-folding/experiments/exp-001/runs/run-001";

test("one embedded run adapts to its container and preserves attempt and view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 392, height: 850 });
  await page.goto(`/embed${path}?attempt=exec-run-001-01`);
  // The same views as the full page (those that do not fit wait under More views);
  // the attempt sits in the compact header.
  await expect(page.getByRole("tab", { name: "Overview", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Monitor" })).toHaveCount(0);
  await expect(page.getByRole("main", { name: "Editor" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Attempts" })).toContainText("exec-run-001-01");
  await expect(page.getByRole("link", { name: "Open in molab" })).toHaveAttribute(
    "href",
    `${path}?attempt=exec-run-001-01`,
  );
  const parameters = page.getByRole("tab", { name: "Parameters", exact: true });
  if (await parameters.isVisible()) await parameters.click();
  else {
    await page.getByRole("button", { name: "More views" }).click();
    await page.getByRole("menuitem", { name: "Parameters" }).click();
  }
  await expect(page).toHaveURL(/tab=parameters&attempt=exec-run-001-01/);
  await page.setViewportSize({ width: 1100, height: 850 });
  await expect(page.getByRole("tab", { name: "Parameters", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("link", { name: "AlphaFold Baseline" })).toHaveAttribute(
    "target",
    "_blank",
  );
  await expect(page.getByRole("main", { name: "Editor" })).toHaveCount(0);
});

test("the workbench responds to editor width independently of the viewport", async ({ page }) => {
  await page.goto(path);
  const editor = page.getByRole("main", { name: "Editor" });
  await expect(editor.getByRole("tab", { name: "Overview", exact: true })).toBeVisible();
  await editor.evaluate((element) => {
    element.style.maxWidth = "392px";
  });
  // Narrow, the page keeps its facts and folds the views that do not fit.
  await expect(editor.getByText("Elapsed", { exact: true })).toBeVisible();
  await expect(editor.getByRole("button", { name: "More views" })).toBeVisible();
});
