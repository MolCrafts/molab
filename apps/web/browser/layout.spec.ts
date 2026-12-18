import { expect, type Locator, test } from "@playwright/test";

import { bounds } from "./bounds";

const experiment = "/projects/protein-folding/experiments/exp-001";

async function expectContinuousRail(slider: Locator) {
  const rail = slider.locator("..").locator(".fui-Slider__rail");
  await expect(rail).toBeVisible();
  await expect(rail).toHaveCSS("background-image", /^linear-gradient\(/);
  await expect(rail).toHaveCSS("background-image", "none", { pseudo: "before" });
}

for (const path of ["/runs", `${experiment}/runs`]) {
  test(`C5.5 C7.1 C8.2 run rows keep names, badges and selection inside their cells at ${path}`, async ({
    page,
  }) => {
    await page.goto(path);
    const filter = page.getByRole("searchbox", { name: "Filter runs" });
    const field = filter.locator("..");
    await expect(field).toHaveCSS("border-top-width", "0px");
    await expect(field).toHaveCSS("border-bottom-width", "1px");
    await expect(field.locator("..")).toHaveCSS("border-top-width", "0px");
    const table = page.getByRole("table", { name: "Runs" });
    const row = table
      .getByRole("row")
      .filter({ has: page.getByRole("checkbox", { name: /^Select (?!all runs)/ }) })
      .first();
    const cells = row.getByRole("cell");
    if (path === "/runs") {
      const pane = await bounds(page.getByRole("main", { name: "Editor" }));
      expect((await bounds(cells.last())).right).toBeLessThanOrEqual(pane.right + 1);
    }
    const box = await bounds(cells.nth(0));
    const indicator = await bounds(row.locator(".fui-Checkbox__indicator"));
    expect(indicator.left).toBeGreaterThanOrEqual(box.left);
    expect(indicator.top).toBeGreaterThanOrEqual(box.top);
    expect(indicator.bottom).toBeLessThanOrEqual(box.bottom);
    const badge = await bounds(row.locator(".fui-Badge"));
    expect(badge.right).toBeLessThanOrEqual((await bounds(cells.nth(2))).left);
    await expect(row).toHaveCSS("outline-style", "none");
    await expect(row).toHaveCSS("border-bottom-width", "1px");
    await row.focus();
    await expect(row).toHaveCSS("outline-width", "2px");
  });
}

test("C5.1 C8.2 facet labels and indicators share a row", async ({ page }) => {
  await page.goto("/runs");
  const checkbox = page
    .getByRole("region", { name: "Status", exact: true })
    .getByRole("checkbox")
    .first();
  const root = checkbox.locator("..");
  const box = await bounds(root.locator(".fui-Checkbox__indicator"));
  const label = await bounds(root.locator("label"));
  expect(box.top).toBeLessThan(label.bottom);
  expect(box.bottom).toBeGreaterThan(label.top);
  expect(box.right).toBeLessThanOrEqual(label.left);
});

test("C5.1 C8.2 the palette shows multiple results below its labeled input", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("combobox", { name: "Go to" }).click();
  const dialog = page.getByRole("region", { name: "Go to" });
  const field = page.getByRole("combobox", { name: "Go to" });
  const list = dialog.getByRole("listbox");
  const results = await bounds(list);
  expect(results.top).toBeGreaterThanOrEqual((await bounds(field)).bottom);
  expect(results.bottom).toBeLessThanOrEqual((await bounds(dialog)).bottom);
  expect(results.height).toBeGreaterThan(
    (await bounds(list.getByRole("option").first())).height * 2,
  );
  await field.press("ArrowDown");
  await expect(field).toHaveAttribute("aria-activedescendant", /.+/);
  await field.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("C3.7 C5.5 C8.2 C8.3 metric detail fills the dialog and smoothing steps along a continuous rail", async ({
  page,
}) => {
  await page.goto("/projects/nve-drift/experiments/exp-nve/runs");
  const boxes = page.getByRole("table", { name: "Runs" }).getByRole("checkbox");
  for (const index of [1, 2, 7, 8]) await boxes.nth(index).press("Space");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("tab", { name: "MolPlot", exact: true }).click();
  const trigger = page.getByRole("button", { name: "Metrics", exact: true });
  await trigger.click();
  const popup = page
    .getByRole("group")
    .filter({ has: page.getByRole("checkbox", { name: "potential_energy" }) })
    .last();
  const button = await bounds(trigger);
  await expect
    .poll(async () => (await bounds(popup)).top)
    .toBeGreaterThanOrEqual(button.bottom - 1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Show identical columns" }).click();
  const metric = page
    .getByRole("columnheader", { name: /potential_energy/ })
    .getByRole("button")
    .first();
  const font = await page.locator("body").evaluate((el) => getComputedStyle(el).fontFamily);
  await metric.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Color by", { exact: true })).toHaveCSS("font-family", font);
  const chart = dialog.getByLabel("Vega visualization", { exact: true });
  expect((await bounds(chart)).width).toBeGreaterThan((await bounds(dialog)).width / 2);
  const smoothing = dialog.getByRole("slider", { name: "EMA smoothing weight" });
  await expectContinuousRail(smoothing);
  await smoothing.press("Home");
  await smoothing.press("ArrowRight");
  await expect(smoothing).toHaveValue("0.01");
});

test("C5.1 registered run output opens with its own metadata before visiting Assets", async ({
  page,
}) => {
  await page.goto(experiment);
  await page
    .getByRole("treeitem", { name: /^batch_size 32/ })
    .locator("> :first-child")
    .first()
    .click();
  // A run's registered products head its Files view.
  await page.getByRole("tab", { name: /^Files/ }).click();
  await page
    .getByRole("navigation", { name: "Run files" })
    .getByRole("button", { name: /^out\/metrics\.json/ })
    .first()
    .click();
  const download = page.getByRole("link", { name: "Download", exact: true });
  await expect(download).toBeVisible();
  expect(
    await download.evaluate(
      async (element) => (await fetch((element as HTMLAnchorElement).href)).ok,
    ),
  ).toBe(true);
});

test("C9.2 the knowledge graph stays centered when its pane changes size", async ({ page }) => {
  await page.goto("/knowledge?project=nve-drift&plugin=relations");
  const map = page.getByRole("region", { name: "Knowledge Map" });
  const nodes = map.getByRole("button", { name: /^[A-Za-z]+: / });
  await expect(map.getByRole("button", { name: /^Hypothesis: Timestep hypothesis/ })).toBeVisible();
  for (const width of [1440, 1100]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(async () => {
        const area = await bounds(map);
        const [left, right] = await nodes.evaluateAll((elements) => {
          const rects = elements.map((element) => element.getBoundingClientRect());
          return [
            Math.min(...rects.map((rect) => rect.left)),
            Math.max(...rects.map((rect) => rect.right)),
          ];
        });
        return Math.abs(area.right - right - (left - area.left));
      })
      .toBeLessThan(12);
  }
});

test("C5.1 the publication project select and its indicator share one field", async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.pathname === "/api/sharing/me") {
        return Promise.resolve(Response.json({ id: "reader", display_name: "Reader" }));
      }
      if (url.pathname === "/api/sharing/worker/inventory") {
        return Promise.resolve(
          Response.json([{ id: "example", name: "Example project", experiments: [] }]),
        );
      }
      return fetch(input, init);
    };
  });
  await page.goto("/publish");
  const select = page.getByRole("combobox", { name: "Project" });
  await select.selectOption("example");
  const input = await bounds(select);
  const indicator = await bounds(select.locator("..").locator("svg"));
  expect(indicator.left).toBeGreaterThan(input.left);
  expect(indicator.right).toBeLessThan(input.right);
  expect(indicator.top).toBeGreaterThan(input.top);
  expect(indicator.bottom).toBeLessThan(input.bottom);
});

test("C4.3 narrow workbench titles and primary actions occupy separate rows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  for (const [path, name] of [
    ["/projects/protein-folding", "New experiment"],
    [`${experiment}/runs/run-001`, "More actions"],
  ]) {
    await page.goto(path);
    const toolbar = page.getByRole("toolbar", { name: "Document commands" });
    const search = await bounds(page.getByRole("banner").getByRole("combobox", { name: "Go to" }));
    const action = await bounds(toolbar.getByRole("button", { name, exact: true }));
    expect(search.bottom).toBeLessThanOrEqual(action.top);
    expect(action.right).toBeLessThanOrEqual((await bounds(toolbar)).right);
  }
});

test("C5.1 direct workspace asset links distinguish registered assets from a confirmed 404", async ({
  page,
}) => {
  await page.goto("/assets/asset-001");
  await expect(page.getByRole("link", { name: "Download asset" })).toBeVisible();
  await page.goto("/assets/unregistered");
  await expect(
    page.getByRole("alert").getByText("Asset not found.", { exact: true }),
  ).toBeVisible();
});

test("C5.1 C8.2 a long trajectory scrubs one frame at a time along a continuous rail", async ({
  page,
}) => {
  const frames = 2048;
  const filename = "trajectory.xyz";
  const content = Array.from(
    { length: frames },
    (_, index) => `1\nFrame ${index}\nH ${index / frames} 0 0\n`,
  ).join("");
  await page.goto("/workspace");
  await expect(page.getByRole("treeitem", { name: "README.md", exact: true })).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Upload file", exact: true }).click(),
  ]);
  await chooser.setFiles({
    name: filename,
    mimeType: "chemical/x-xyz",
    buffer: Buffer.from(content),
  });
  await page
    .getByRole("dialog", { name: "Upload file" })
    .getByRole("button", { name: "Upload" })
    .click();
  await page.getByRole("treeitem", { name: filename, exact: true }).dblclick();
  await page.getByRole("button", { name: "Preview to the side" }).click();
  const slider = page.getByRole("slider", { name: "Frame", exact: true });
  await expect(page.getByText(`1 / ${frames}`, { exact: true })).toBeVisible();
  await expectContinuousRail(slider);
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("1");
  await expect(page.getByText(`2 / ${frames}`, { exact: true })).toBeVisible();
});

/** Painted text bounds, including individual lines of wrapping inline text. */
async function textBoxes(locator: Locator, text: string) {
  return locator.evaluate((element, value) => {
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
      if (node.textContent?.trim() !== value) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects(), (rect) => rect.toJSON() as DOMRect);
    }
    throw new Error(`Missing text '${value}' in '${element.textContent}'`);
  }, text);
}

for (const width of [1440, 2560]) {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(`${width}px ${scheme}`, () => {
      test.use({ viewport: { width, height: width === 1440 ? 900 : 1291 }, colorScheme: scheme });

      test("C4.2 C4.3 C7.1 run headers align with their values and explorer statuses fit", async ({
        page,
      }) => {
        for (const path of ["/runs", `${experiment}/runs`]) {
          await page.goto(path);
          const table = page.getByRole("table", { name: "Runs" });
          const cells = table.locator("tbody tr").first().getByRole("cell");
          const heads = table.getByRole("columnheader");
          await expect(cells.nth(1).locator(".fui-Badge")).toBeVisible();
          for (let i = 1; i < (await heads.count()); i++) {
            const head = heads.nth(i);
            const cell = cells.nth(i);
            const name = (await head.innerText()).trim();
            const [label] = await textBoxes(head, name);
            const edge = await cell.evaluate((td) => {
              const badge = td.querySelector(".fui-Badge");
              if (badge) return { numeric: false, x: badge.getBoundingClientRect().left };
              const numeric = getComputedStyle(td).textAlign === "right";
              const nodes = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
              for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
                if (!node.textContent?.trim()) continue;
                const range = document.createRange();
                range.selectNodeContents(node);
                const rect = range.getBoundingClientRect();
                if (rect.width) return { numeric, x: numeric ? rect.right : rect.left };
              }
              throw new Error(`No visible value in ${td.textContent}`);
            });
            if (edge.numeric) await expect(cell).toHaveCSS("font-variant-numeric", "tabular-nums");
            if (edge.numeric || name === "target" || name === "id") {
              const wrapped = await table
                .locator(`tbody td:nth-child(${i + 1})`)
                .evaluateAll((values) =>
                  values
                    .filter((td) => {
                      const range = document.createRange();
                      range.selectNodeContents(td);
                      return (
                        new Set(Array.from(range.getClientRects(), (line) => line.top)).size > 1
                      );
                    })
                    .map((td) => td.textContent),
                );
              expect(wrapped, name).toEqual([]);
            }
            expect(
              Math.abs((edge.numeric ? label.right : label.left) - edge.x),
              name,
            ).toBeLessThanOrEqual(1);
            if (name === "status") {
              const badge = await bounds(cell.locator(".fui-Badge"));
              expect(badge.right).toBeLessThan((await bounds(cells.nth(i + 1))).left);
            }
          }
        }
        const tree = page.getByRole("tree", { name: "Explorer", exact: true });
        const badge = tree.getByRole("img", { name: "Running", exact: true }).last();
        await expect(badge).toBeVisible();
        const divider = await page
          .getByRole("separator", { name: "Resize side bar" })
          .evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
        await page.mouse.move(divider.x + divider.width / 2, divider.y + divider.height / 2);
        await page.mouse.down();
        await page.mouse.move(
          divider.x - (await bounds(tree)).width + 200,
          divider.y + divider.height / 2,
        );
        await page.mouse.up();
        expect((await bounds(tree)).width).toBeLessThan(210);
        const clipped = await tree.evaluate((root) => {
          const box = root.getBoundingClientRect();
          let ellipses = 0;
          for (const item of root.querySelectorAll(".fui-TreeItemLayout")) {
            for (const el of [item, ...item.querySelectorAll('[role="img"]')]) {
              const rect = el.getBoundingClientRect();
              if (rect.left < box.left - 1 || rect.right > box.right + 1)
                throw new Error(`Outside tree: ${el.textContent}`);
            }
            const label = item.querySelector(".fui-TreeItemLayout__main > span:last-child");
            if (label && label.scrollWidth > label.clientWidth) {
              if (getComputedStyle(label).textOverflow !== "ellipsis" || !label.clientWidth)
                throw new Error(`Clipped: ${label.textContent}`);
              ellipses++;
            }
          }
          return { ellipses, overflow: root.scrollWidth - root.clientWidth };
        });
        expect(clipped.ellipses).toBeGreaterThan(0);
        expect(clipped.overflow).toBeLessThanOrEqual(1);
      });

      test("C4.2 C4.3 C7.1 attempt rows fit their identity, status, times and actions", async ({
        page,
      }) => {
        const run = `${experiment}/runs/run-001`;
        await page.goto(`${run}?tab=attempts`);
        const rows = page.getByRole("list", { name: "Attempts" }).getByRole("listitem");
        await expect(rows.first()).toBeVisible();
        for (const row of await rows.all()) {
          const box = await bounds(row);
          for (const part of await row.locator(":scope > *").all()) {
            const inner = await bounds(part);
            expect(inner.left).toBeGreaterThanOrEqual(box.left - 1);
            expect(inner.right).toBeLessThanOrEqual(box.right + 1);
          }
          const id = row
            .locator("span")
            .filter({ hasText: /^exec-run-001-\d+$/ })
            .first();
          const text = (await id.innerText()).trim();
          expect(await textBoxes(id, text)).toHaveLength(1);
          await expect(row.getByRole("button", { name: /^Open log of / })).toBeVisible();
        }
        await expect(
          rows
            .first()
            .locator("div", { hasText: /\d{2}:\d{2}/ })
            .last(),
        ).toHaveCSS("font-variant-numeric", "tabular-nums");
      });

      test("C4.3 C8.2 comparison headers expose each complete run name and single-line ID", async ({
        page,
      }) => {
        await page.goto("/projects/nve-drift/experiments/exp-nve/runs");
        const boxes = page.getByRole("table", { name: "Runs" }).getByRole("checkbox");
        for (const i of [1, 2, 7, 8]) await boxes.nth(i).press("Space");
        await page.getByRole("button", { name: "Compare", exact: true }).press("Enter");
        const table = page.getByRole("table", { name: "Compared runs" });
        const heads = table.locator("thead th");
        await expect(heads).toHaveCount(5);
        for (let i = 1; i <= 4; i++) {
          const head = heads.nth(i);
          const open = head.getByRole("button").first();
          const name = (await open.innerText()).trim();
          await expect(open).toHaveAccessibleName(name);
          await open.focus();
          await expect(open).toBeFocused();
          const rect = await bounds(open);
          for (const line of await textBoxes(open, name)) {
            expect(line.left).toBeGreaterThanOrEqual(rect.left - 1);
            expect(line.right).toBeLessThanOrEqual(rect.right + 1);
          }
          await open.hover({ trial: true });
          const id = `md-${["001", "002", "007", "008"][i - 1]}`;
          expect(await textBoxes(head, id)).toHaveLength(1);
        }
      });
    });
  }
}
