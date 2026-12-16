import { expect, test } from "@playwright/test";

const path = "/projects/protein-folding/experiments/exp-001/runs/run-001";

test("one embedded run adapts to its container and preserves attempt and view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 392, height: 850 });
  await page.goto(`/embed${path}?attempt=exec-run-001-01`);
  await expect(page.getByRole("tab")).toHaveCount(4);
  for (const name of ["Overview", "Figures", "Logs", "Assets"])
    await expect(page.getByRole("tab", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("main", { name: "Editor" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Timeline" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open in molab" })).toHaveAttribute(
    "href",
    `${path}?attempt=exec-run-001-01`,
  );
  await page.getByRole("button", { name: "More views" }).click();
  await page.getByRole("menuitem", { name: "Params" }).click();
  await expect(page).toHaveURL(/tab=parameters&attempt=exec-run-001-01/);
  await page.setViewportSize({ width: 1100, height: 850 });
  await expect(page.getByRole("tab", { name: "Params" })).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link").first(),
  ).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("main", { name: "Editor" })).toHaveCount(0);
});

test("the workbench responds to editor width independently of the viewport", async ({ page }) => {
  await page.goto(path);
  const editor = page.getByRole("main", { name: "Editor" });
  await expect(editor.getByRole("tab", { name: "Overview", exact: true })).toBeVisible();
  await editor.evaluate((element) => {
    element.style.maxWidth = "392px";
  });
  await expect(editor.getByRole("tab", { name: "Figures", exact: true })).toBeVisible();
  await expect(editor.getByRole("heading", { name: "Timeline" })).toHaveCount(0);
});
