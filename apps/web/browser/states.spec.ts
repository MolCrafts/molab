import { expect, type Locator, test } from "@playwright/test";
import { accessibilityViolations } from "./axe";

import { bounds } from "./bounds";

const acceptance = [
  { theme: "light", viewport: { width: 1440, height: 900 } },
  { theme: "dark", viewport: { width: 2560, height: 1291 } },
] as const;

async function closedFailure(message: Locator, statement: string) {
  const disclosure = message.getByRole("button", { name: "Details", exact: true });
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await expect(message.getByRole("button")).toHaveText(["Details"]);
  const sentence = await bounds(message.getByText(statement, { exact: true }));
  const control = await bounds(disclosure);
  const box = await bounds(message);
  expect(Math.abs(sentence.y + sentence.height / 2 - control.y - control.height / 2)).toBeLessThan(
    3,
  );
  expect(box.height).toBeLessThanOrEqual(40);
  expect(box.x + box.width - control.x - control.width).toBeLessThanOrEqual(24);
  return disclosure;
}

// Decision 3 · C7.4 C8.2. Compare positions in the bar's coordinate space:
// an anchored notification or centered dialog can move as its content grows.
async function verifyFirstLine(bar: Locator, statement: string) {
  const title = bar.getByText(statement, { exact: true });
  const button = bar.getByRole("button", { name: "Details", exact: true });
  async function positions() {
    return bar.evaluate((el, text) => {
      const sentence = [...el.querySelectorAll("*")].find((node) => node.textContent === text);
      const icon = el.querySelector("svg");
      if (!sentence || !icon) throw new Error("Missing message sentence or status icon");
      const origin = el.getBoundingClientRect();
      return [icon, sentence, ...el.querySelectorAll("button")].map((part) => {
        const r = part.getBoundingClientRect();
        return [r.x - origin.x, r.y - origin.y, r.width, r.height];
      });
    }, statement);
  }
  const before = await positions();
  const endOfLabel = await button.evaluate((el) => {
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
    if (!text) throw new Error("Missing Details label");
    const range = document.createRange();
    range.selectNodeContents(text);
    return range.getBoundingClientRect().right;
  });
  expect((await bounds(button.locator("svg"))).x).toBeGreaterThanOrEqual(endOfLabel);
  await button.focus();
  await button.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(button).toBeFocused();
  const panel = bar.getByRole("region", { name: "Error details" });
  await expect(panel).toBeVisible();
  const after = await positions();
  for (const [i, rect] of before.entries()) {
    for (const [j, value] of rect.entries()) {
      expect(Math.abs(after[i][j] - value)).toBeLessThanOrEqual(1);
    }
  }
  expect(Math.abs((await bounds(panel)).x - (await bounds(title)).x)).toBeLessThanOrEqual(1);
}

for (const { theme, viewport } of acceptance) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme, viewport });

    test("C7.3 C8.2 a filter names the missing runs and clears back to keyboard-readable results", async ({
      page,
    }) => {
      await page.goto("/runs?q=zzz");
      const editor = page.getByRole("main");
      await expect(editor.getByRole("heading", { name: "No run matches “zzz”." })).toBeVisible();
      await expect(
        editor.getByRole("table", { name: "Runs" }).getByRole("columnheader").first(),
      ).toBeVisible();
      const clear = editor.getByRole("button", { name: "Clear filter", exact: true });
      await clear.press("Enter");
      const row = editor.getByRole("table", { name: "Runs" }).getByRole("row").nth(1);
      await expect(row).toBeVisible();
      const skip = page.getByRole("button", { name: "Skip to content" });
      await skip.focus();
      await skip.press("Enter");
      await expect(row).toBeFocused();
      const badge = row.locator(".fui-Badge");
      expect(
        await badge.evaluate(
          (el) =>
            parseFloat(getComputedStyle(el).fontSize) /
            parseFloat(getComputedStyle(el).getPropertyValue("--fontSizeBase200")),
        ),
      ).toBeGreaterThanOrEqual(1);
    });

    test("Decision B · C7.4 a failure wraps only when necessary and isolates its details", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const fetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = new URL(input instanceof Request ? input.url : String(input), location.href);
          if (
            url.pathname.endsWith("/projects/protein-folding/experiments") &&
            !sessionStorage.getItem("recovery")
          ) {
            return Promise.resolve(
              Response.json(
                { detail: "The experiments could not be read." },
                { status: 500, statusText: "Internal Server Error" },
              ),
            );
          }
          return fetch(input, init);
        };
      });
      await page.goto("/projects/protein-folding/experiments");
      const message = page.getByRole("main").getByRole("alert");
      await expect(
        message.getByText("Could not load Protein Folding.", { exact: true }),
      ).toBeVisible();
      const detail = page.getByText("The experiments could not be read.", { exact: true });
      await expect(detail).toBeHidden();
      const disclosure = await closedFailure(message, "Could not load Protein Folding.");
      await disclosure.press("Enter");
      await expect(disclosure).toHaveAttribute("aria-expanded", "true");
      await expect(detail).toBeVisible();
      await page.evaluate(() => sessionStorage.setItem("recovery", "ready"));
      await disclosure.press("Enter");
      await page.getByRole("button", { name: "Refresh projects" }).click();
      await expect(page.getByRole("row", { name: /AlphaFold Baseline/ })).toBeVisible();
      await expect(message).toHaveCount(0);
    });

    test("Frame 09 · C7.4 a failed dashboard inventory has recovery, detail and an offline status", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const fetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = new URL(input instanceof Request ? input.url : String(input), location.href);
          if (url.pathname.endsWith("/workspace/runs") && !sessionStorage.getItem("recovery")) {
            window.dispatchEvent(new Event("inventory-request"));
            return Promise.resolve(
              Response.json({ detail: "The run index could not be read." }, { status: 500 }),
            );
          }
          return fetch(input, init);
        };
      });
      await page.goto("/");
      const message = page.getByRole("region", { name: "Workspace problems" }).getByRole("alert");
      await expect(message).toContainText("Runs are unavailable");
      await expect(page.getByText("Not connected", { exact: true })).toBeVisible();
      await expect(page.getByText(/Synced just now/i)).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "No runs yet" })).toHaveCount(0);
      const disclosure = await closedFailure(message, "Runs are unavailable.");
      await disclosure.press("Enter");
      await expect(disclosure).toHaveAttribute("aria-expanded", "true");
      // A background inventory poll must leave the open disclosure and its focus intact.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            window.addEventListener("inventory-request", () => resolve(), { once: true }),
          ),
      );
      await expect(message.getByRole("region", { name: "Error details" })).toContainText(
        "The run index could not be read.",
      );
      await page.evaluate(() => sessionStorage.setItem("recovery", "ready"));
      await disclosure.press("Enter");
      await page.getByRole("button", { name: "More actions", exact: true }).click();
      await page.getByRole("menuitem", { name: "Sync now" }).click();
      await expect(
        page.getByRole("region", { name: "Needs attention", exact: true }),
      ).toBeVisible();
      await expect(message).toHaveCount(0);
    });

    test("Decision B · C7.4 C8.2 the editor keeps Save in its toolbar and dismisses a failed save after Details", async ({
      page,
    }) => {
      await page.goto("/projects/protein-folding/experiments/exp-001/workflow");
      const toolbar = page.getByRole("toolbar", { name: "Workflow" });
      await toolbar.getByRole("button", { name: "Source", exact: true }).click();
      const source = page.getByRole("textbox", { name: "Editor content" });
      await source.focus();
      await source.press("Control+Home");
      await page.keyboard.insertText("tasks: ");
      await source.press("Escape");
      await toolbar.getByRole("button", { name: "Save", exact: true }).click();
      const failure = page.getByRole("alert").filter({ hasText: "Could not save the workflow." });
      const details = failure.getByRole("button", { name: "Details" });
      const dismiss = failure.getByRole("button", { name: "Dismiss" });
      await expect(failure.getByRole("button")).toHaveCount(2);
      expect((await bounds(details)).x).toBeLessThan((await bounds(dismiss)).x);
      await verifyFirstLine(failure, "Could not save the workflow.");
      await expect(failure.getByRole("region", { name: "Error details" })).toContainText(
        "valid JSON",
      );
      await details.press("Space");
      await expect(details).toHaveAttribute("aria-expanded", "false");
      await expect(details).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(dismiss).toBeFocused();
      await dismiss.press("Enter");
      await expect(failure).toHaveCount(0);
      await expect(toolbar.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
    });

    test("Decision A · C4.4 sharing and publication show the accessible product mark", async ({
      page,
    }) => {
      for (const path of ["/shared", "/publish"]) {
        await page.goto(path);
        const header = page.getByRole("banner").first();
        const mark = header.getByRole("img", { name: "MolAb", exact: true });
        await expect(mark).toHaveAttribute("title", "MolAb");
        await expect(header).toHaveText("");
      }
    });

    test("C4.3 C7.3 knowledge search stays inside the explorer and clears the active search", async ({
      page,
    }) => {
      await page.goto("/knowledge");
      const trigger = page.getByRole("button", { name: "Search knowledge", exact: true });
      await trigger.click();
      const input = page.getByRole("textbox", { name: "Search knowledge" });
      await input.fill("zzznomatch");
      await expect(page.getByText("No document matches “zzznomatch”.")).toBeVisible();
      const anchor = await bounds(trigger);
      const field = await bounds(input);
      expect(field.y).toBeGreaterThanOrEqual(anchor.y + anchor.height);
      const sidebar = await bounds(trigger.locator("xpath=ancestor::aside[1]"));
      expect(field.x).toBeGreaterThanOrEqual(sidebar.x);
      expect(field.x + field.width).toBeLessThanOrEqual(sidebar.x + sidebar.width);
      await input.press("Escape");
      await page.getByRole("button", { name: "Clear filter", exact: true }).click();
      await expect(page.getByRole("heading", { name: "No matching documents" })).toHaveCount(0);
    });

    test("C7.1 C4.3 attention rows expose the run, experiment and recorded failure", async ({
      page,
    }) => {
      await page.goto("/");
      const reason = page
        .getByRole("region", { name: "Needs attention", exact: true })
        .getByRole("button", { name: /AlphaFold Baseline/i })
        .first();
      await expect(reason).toBeVisible();
      await expect(reason).toContainText("AlphaFold Baseline");
      await expect(reason.getByRole("img", { name: "Failed" })).toBeVisible();
      await reason.focus();
      await expect(page.getByRole("tooltip")).toContainText("CUDA out of memory");
      expect(
        await reason.evaluate(
          (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
        ),
      ).toBe(true);
    });

    test("C8.7 commands show the platform binding after the command name", async ({ page }) => {
      await page.goto("/runs");
      await page.getByRole("table", { name: "Runs" }).getByRole("row").nth(1).waitFor();
      await page.keyboard.press("Control+Shift+P");
      const option = page.getByRole("option", { name: /Close editor/ });
      const hint = option.locator("kbd");
      await expect(hint).toHaveAccessibleName("Alt+W");
      await expect(hint.locator("span")).toHaveText(["Alt", "W"]);
      const offset = await hint.evaluate((el) => {
        const parent = el.closest('[role="option"]');
        if (!parent) throw new Error("Shortcut is outside its command option");
        return {
          hint: el.getBoundingClientRect().right,
          edge: parent.getBoundingClientRect().right,
          width: parent.clientWidth,
        };
      });
      expect(offset.edge - offset.hint).toBeLessThan(offset.width / 4);
    });

    for (const [path, title] of [
      ["/compare", "Nothing to compare"],
      ["/settings?q=zzz", "No setting matches “zzz”."],
      ["/runs?q=zzz", "No run matches “zzz”."],
    ]) {
      test(`C8.1 scans the settled ${title} view`, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
        expect(await accessibilityViolations(page)).toEqual([]);
      });
    }
  });
}

test("C7.4 C4.3 C8.2 a 390px error bar keeps equal padding and scrolls a 60-line diagnostic within eight lines", async ({
  page,
}) => {
  const diagnostic = Array.from({ length: 60 }, (_, i) =>
    i === 0 ? "path/".padEnd(4096, "x") : `Diagnostic line ${i + 1}`,
  ).join("\n");
  await page.addInitScript((detail) => {
    const fetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method === "POST" && new URL(request.url).pathname.endsWith("/projects"))
        throw new Error(detail);
      return fetch(input, init);
    };
  }, diagnostic);
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto("/projects");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Spectroscopy");
  await dialog.getByRole("button", { name: "Create project" }).click();
  const bar = dialog.getByRole("alert");
  async function measurePadding() {
    return bar.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const content = [...el.querySelectorAll("svg, button, .fui-MessageBarBody, section")].map(
        (node) => node.getBoundingClientRect(),
      );
      return {
        css: [style.paddingTop, style.paddingBottom],
        top: Math.min(...content.map((r) => r.top)) - rect.top - parseFloat(style.borderTopWidth),
        bottom:
          rect.bottom -
          Math.max(...content.map((r) => r.bottom)) -
          parseFloat(style.borderBottomWidth),
        height: rect.height,
        gap: parseFloat(style.getPropertyValue("--spacingVerticalXS")),
      };
    });
  }
  await expect(bar).toBeVisible();
  const closed = await measurePadding();
  await verifyFirstLine(bar, "Could not create the project.");
  await bar.evaluate((el) =>
    Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
  );
  const open = await measurePadding();
  for (const state of [closed, open]) {
    expect(state.css[0]).toBe(state.css[1]);
    expect(Math.abs(state.top - state.bottom)).toBeLessThanOrEqual(1);
  }
  const panel = bar.getByRole("region", { name: "Error details" });
  await expect(panel).toContainText(diagnostic);
  const metrics = await panel.evaluate((el) => {
    const end = el.scrollHeight - el.clientHeight;
    el.scrollTop = end;
    return {
      horizontalOverflow: el.scrollWidth - el.clientWidth,
      verticalOverflow: end,
      height: el.clientHeight,
      remaining: end - el.scrollTop,
    };
  });
  expect(metrics.remaining).toBeLessThanOrEqual(1);
  expect(metrics.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(metrics.verticalOverflow).toBeGreaterThan(0);
  const lineHeight = await panel
    .getByText(diagnostic)
    .evaluate((el) => Number.parseFloat(getComputedStyle(el).lineHeight));
  expect(metrics.height).toBeLessThanOrEqual(8 * lineHeight + 1);
  expect(open.height - closed.height).toBeLessThanOrEqual(8 * lineHeight + open.gap + 1);
  const box = await bounds(bar);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(390);
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeInViewport();
});
