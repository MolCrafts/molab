import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";

const experiment = "/projects/protein-folding/experiments/exp-001";
const workflow = `${experiment}/workflow`;
const run = `${experiment}/runs/run-001`;

test("C1.4 C2.1 C3.7 an installed ESM plugin renders with the workbench provider", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings/plugin.example.about");
  const status = page
    .getByRole("region", { name: "Example plugin" })
    .getByText("Example plugin active");
  await expect(status).toBeVisible();
  const background = () => status.evaluate((el) => getComputedStyle(el).backgroundColor);
  const themeColor = () =>
    page
      .getByRole("main", { name: "Editor" })
      .evaluate((el) => getComputedStyle(el).getPropertyValue("--colorBrandBackground").trim());
  const plugin = page.getByRole("region", { name: "Example plugin" });
  for (const property of ["font-family", "color"]) {
    const value = await page
      .locator("body")
      .evaluate((body, name) => getComputedStyle(body).getPropertyValue(name), property);
    await expect(plugin).toHaveCSS(property, value);
  }
  const light = await themeColor();
  const lightBadge = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(themeColor).not.toBe(light);
  await expect.poll(background).not.toBe(lightBadge);
});

test("C5.1 C8.3 create a project and experiment after correcting invalid fields", async ({
  page,
}) => {
  await page.goto("/projects");
  const createProject = page.getByRole("button", { name: "New project", exact: true });
  await createProject.press("Enter");
  const project = page.getByRole("dialog", { name: "New project" });
  const submitProject = project.getByRole("button", { name: "Create project" });
  await submitProject.press("Enter");
  await expect(project.getByText("Enter a project name.")).toBeVisible();
  await project.getByRole("textbox", { name: "Name" }).fill("Spectroscopy");
  await submitProject.press("Enter");
  await expect(project).toBeHidden();
  const entry = page.getByRole("treeitem", { name: "Spectroscopy", exact: true });
  await entry.press("Enter");
  const createExperiment = page.getByRole("button", { name: "New experiment", exact: true });
  await createExperiment.press("Enter");
  const form = page.getByRole("dialog", { name: "New experiment" });
  const submit = form.getByRole("button", { name: "Create experiment" });
  await submit.press("Enter");
  await expect(form.getByText("Enter an experiment name.")).toBeVisible();
  await form.getByRole("textbox", { name: "Name" }).fill("Infrared spectrum");
  const parameters = form.getByRole("textbox", { name: "Parameters (JSON)" });
  await parameters.fill("[]");
  await submit.press("Enter");
  await expect(form.getByText("Parameters must be a JSON object.")).toBeVisible();
  await parameters.fill('{"temperature":300}');
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/experiments"),
  );
  await submit.press("Enter");
  expect((await response).ok()).toBe(true);
  await expect(form).toBeHidden();
  // The empty state gives way to the overview, which lists the new experiment.
  await expect(
    page.getByRole("region", { name: /Timeline/ }).getByText("Infrared spectrum"),
  ).toBeVisible();
});

test("C5.1 C7.1 read workflow tasks, move a graph node and read run status", async ({ page }) => {
  await page.goto(workflow);
  const task = page.getByRole("button", { name: "train model.alphafold" });
  await expect(task).toBeVisible();
  const box = await task.boundingBox();
  if (!box) throw new Error("Workflow node has no bounds");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await task.boundingBox())?.x ?? box.x).toBeGreaterThan(box.x + 10);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => Math.abs(((await task.boundingBox())?.x ?? Infinity) - box.x))
    .toBeLessThan(3);
  await page.setViewportSize({ width: 640, height: 600 });
  await page.reload();
  await expect(
    page
      .getByRole("list", { name: "Tasks in run order" })
      .getByRole("button", { name: /train model.alphafold/ }),
  ).toBeVisible();
  await page.goto(run);
  await expect(
    page.getByLabel("Run readouts").getByText("Succeeded", { exact: true }),
  ).toBeVisible();
});

test("C8.1 C5.5 C8.2 ticked runs open the experiment's Metrics comparing them, by keyboard", async ({
  page,
}) => {
  await page.goto(`${experiment}/runs`);
  const boxes = page.getByRole("table", { name: "Runs" }).getByRole("checkbox");
  await boxes.nth(1).press("Space");
  await boxes.nth(2).press("Space");
  await page.getByRole("button", { name: "Compare 2 in Metrics", exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/experiments\/exp-001\/metrics\?compare=/);
  await expect(page.getByRole("heading", { name: "Comparing 2 runs" })).toBeVisible();
  await expect(page.getByText(/^(Parameters that differ|No parameter differs)/)).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    expect(await accessibilityViolations(page)).toEqual([]);
  }
  await page
    .getByRole("button", { name: /^Remove / })
    .first()
    .press("Enter");
  await expect(page.getByRole("heading", { name: "Comparing 1 run" })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: /^Comparing/ })).toHaveCount(0);
  await expect(page).toHaveURL(/\/experiments\/exp-001\/metrics$/);
});

test("C8.1 C8.2 runs ticked at /runs open their experiment's Metrics comparing them", async ({
  page,
}) => {
  await page.goto("/runs");
  const facet = page
    .getByRole("region", { name: "Experiment" })
    .getByRole("checkbox", { name: "AlphaFold Baseline" });
  // The facet is controlled by the URL: it reads checked once the navigation lands.
  await facet.click();
  await expect(facet).toBeChecked();
  const boxes = page.getByRole("table", { name: "Runs" }).getByRole("checkbox");
  await boxes.nth(1).press("Space");
  await boxes.nth(2).press("Space");
  const compare = page.getByRole("button", { name: "Compare 2 in Metrics" });
  await expect(compare).toBeEnabled();
  await compare.press("Enter");
  await expect(page).toHaveURL(/\/experiments\/exp-001\/metrics\?compare=/);
  await expect(page.getByRole("heading", { name: "Comparing 2 runs" })).toBeVisible();
});

test("C5.4 C8.2 the explorer opens, enters and leaves a branch with arrow keys", async ({
  page,
}) => {
  await page.goto("/projects");
  const tree = page.getByRole("tree", { name: "Explorer" });
  // One served folder lists its projects at the root.
  const project = tree.getByRole("treeitem", { name: "Protein Folding", exact: true });
  await project.focus();
  await project.press("ArrowRight");
  await expect(project).toHaveAttribute("aria-expanded", "true");
  // The first treeitem can still be the transient Loading… row. Enter the
  // branch once its first experiment is available to receive focus.
  const experiment = project.getByRole("treeitem", { name: "AlphaFold Baseline", exact: true });
  await expect(experiment).toBeVisible();
  await project.press("ArrowRight");
  await expect(experiment).toBeFocused();
  await experiment.press("ArrowLeft");
  await expect(project).toBeFocused();
  await project.press("ArrowLeft");
  await expect(project).toHaveAttribute("aria-expanded", "false");
  await project.press("ArrowDown");
  await expect(tree.getByRole("treeitem", { name: "Catalyst Search", exact: true })).toBeFocused();
});

test("C5.1 C8.2 open a knowledge document, edit a paragraph and save it", async ({ page }) => {
  await page.goto("/knowledge");
  await page.getByRole("treeitem", { name: "coarse-timestep-drift.md" }).press("Enter");
  const doc = page.getByRole("article");
  await expect(doc.getByRole("heading", { name: "Coarse timestep drift" })).toBeVisible();
  await doc.getByRole("button", { name: "Edit", exact: true }).first().press("Enter");
  const editor = doc.getByRole("textbox", { name: "Document text" });
  await editor.focus();
  await expect(doc.locator(".doc-inline-editor")).toHaveCSS("outline-style", "none");
  await editor.press("End");
  await page.keyboard.insertText(" Reviewed at 300 K.");
  await expect(editor).toContainText("Reviewed at 300 K.");
  await editor.press("Escape");
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PUT" && new URL(r.url()).pathname.endsWith("/knowledge/doc"),
  );
  await page.keyboard.press("Control+s");
  expect((await saved).ok()).toBe(true);
  await expect(doc.getByText(/Reviewed at 300 K\./).first()).toBeVisible();
});

test("C9.1 C9.2 Monaco, chart axes and the chart ink follow the active theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(workflow);
  await page.getByRole("button", { name: "Source", exact: true }).press("Enter");
  const editor = page.getByRole("textbox", { name: "Editor content" });
  await editor.focus();
  await expect(editor).toBeFocused();
  const ground = () =>
    page
      .locator(".monaco-editor .monaco-editor-background")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  const lightEditor = await ground();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(ground).not.toBe(lightEditor);
  await page.goto(`${run}?tab=metrics`);
  const chart = page.locator("main svg.marks").first();
  const series = chart.locator(".mark-line path").first();
  const axis = chart.locator(".role-axis-label text").first();
  await expect(series).toBeVisible();
  const darkAxis = await axis.getAttribute("fill");
  // Foundations · Dark: a single series is drawn in the ink of the theme, lightened on dark.
  await expect(series).toHaveAttribute("stroke", "#4F9BE0");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => axis.getAttribute("fill")).not.toBe(darkAxis);
  await expect(series).toHaveAttribute("stroke", "#0C5DA5");
});

for (const theme of ["light", "dark"] as const) {
  test(`C8.1 populated project passes WCAG 2.1 AA in ${theme}`, async ({ page }) => {
    await page.setViewportSize(
      theme === "dark" ? { width: 2560, height: 1291 } : { width: 1440, height: 900 },
    );
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/projects/protein-folding");
    await expect(page.getByLabel("Project readouts")).toBeVisible();
    await expect(page.getByRole("region", { name: /Timeline/ })).toBeVisible();
    expect(await accessibilityViolations(page)).toEqual([]);
  });
  // Dashboard is present but disabled in this version (rail, frames).
  for (const [name, route] of [
    ["Runs", "/runs"],
    ["Assets", "/assets"],
    ["Knowledge", "/knowledge"],
  ]) {
    test(`C8.1 ${name} passes WCAG 2.1 AA in ${theme}`, async ({ page }) => {
      await page.setViewportSize(
        theme === "dark" ? { width: 2560, height: 1291 } : { width: 1440, height: 900 },
      );
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(route);
      const destination = page
        .getByRole("navigation", { name: "Activity bar" })
        .getByRole("button", { name, exact: true });
      await expect(destination).toHaveAttribute("aria-pressed", "true");
      const content = page.getByRole("main");
      const loaded =
        name === "Runs"
          ? content.getByRole("table", { name: "Runs" }).getByRole("row").nth(1)
          : name === "Assets"
            ? content.getByRole("button", { name: /alphafold\.pt/ }).first()
            : content.getByRole("heading", { name: "No document open" });
      await expect(loaded).toBeVisible();
      await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      expect(await accessibilityViolations(page)).toEqual([]);
    });
  }
  test(`C5.4 C8.1 the populated Files explorer passes WCAG 2.1 AA in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize(
      theme === "dark" ? { width: 2560, height: 1291 } : { width: 1440, height: 900 },
    );
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/workspace");
    const files = page.getByRole("tree", { name: "Explorer" });
    await expect(files.getByRole("treeitem", { name: "README.md", exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    expect(await accessibilityViolations(page)).toEqual([]);
  });
}

test("C4.3 the workbench keeps navigation and the active editor usable at 150% text and 200% zoom", async ({
  page,
}) => {
  await page.goto("/settings/appearance");
  const sizes = page.getByRole("combobox", { name: "Text size" });
  await sizes.press("Enter");
  await sizes.press("End");
  await sizes.press("Enter");
  await expect(sizes).toContainText("150\u202f%");
  // Chromium reflows a 1280x850 window at 200% zoom into 640x425 CSS pixels.
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setDeviceMetricsOverride", {
    width: 640,
    height: 425,
    screenWidth: 640,
    screenHeight: 425,
    deviceScaleFactor: 2,
    mobile: false,
  });
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2);
  await page.getByRole("button", { name: /Open navigation/ }).press("Enter");
  const drawer = page.getByRole("dialog", { name: "Navigation" });
  await expect(drawer.getByRole("navigation", { name: "Activity bar" })).toBeInViewport();
  await drawer.getByRole("button", { name: "Close navigation" }).press("Enter");
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("main", { name: "Editor" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
