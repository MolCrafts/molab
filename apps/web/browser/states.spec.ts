import { expect, test } from "@playwright/test";
import { shortcut } from "../src/app/shell/keys";
import { accessibilityViolations } from "./axe";

import { bounds } from "./bounds";

const acceptance = [
  { theme: "light", viewport: { width: 1440, height: 900 } },
  { theme: "dark", viewport: { width: 2560, height: 1291 } },
] as const;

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
      const status = row.getByRole("img");
      expect(
        await status.evaluate(
          (el) =>
            el.getBoundingClientRect().height /
            parseFloat(getComputedStyle(el).getPropertyValue("--fontSizeBase200")),
        ),
      ).toBeGreaterThanOrEqual(1);
    });

    test("C7.4 a failed project inventory reports the server detail and recovers from Refresh projects", async ({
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
      const detail = message.getByText("The experiments could not be read.", { exact: true });
      await expect(detail).toBeHidden();
      await expect(message.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
      await message.getByRole("button", { name: "Details" }).click();
      await expect(detail).toBeVisible();
      await page.evaluate(() => sessionStorage.setItem("recovery", "ready"));
      await page.getByRole("button", { name: "Refresh projects" }).click();
      await expect(
        page
          .getByRole("list", { name: "Experiments" })
          .getByRole("button", { name: "AlphaFold Baseline", exact: true }),
      ).toBeVisible();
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
      await expect(message.getByText("Runs are unavailable.", { exact: true })).toBeVisible();
      await expect(page.getByText("Not connected", { exact: true })).toBeVisible();
      await expect(page.getByText(/Synced just now/i)).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "No runs yet" })).toHaveCount(0);
      await expect(message.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
      await message.getByRole("button", { name: "Details" }).click();
      // The inventory can poll again while the user is reading its failure.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            window.addEventListener("inventory-request", () => resolve(), { once: true }),
          ),
      );
      await expect(
        message.getByText("List workspace runs failed (500): The run index could not be read.", {
          exact: true,
        }),
      ).toBeVisible();
      await page.evaluate(() => sessionStorage.setItem("recovery", "ready"));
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
      await expect(
        failure.getByText("Could not save the workflow.", { exact: true }),
      ).toBeVisible();
      await failure.getByRole("button", { name: "Details" }).click();
      await expect(failure.getByText(/Couldn't save: the source is not valid JSON/)).toBeVisible();
      await failure.getByRole("button", { name: "Dismiss" }).click();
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
      const binding = shortcut("alt+w", await page.evaluate(() => navigator.platform));
      await expect(hint).toHaveAccessibleName(binding);
      await expect(hint.locator("span")).toHaveText(binding.split("+"));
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

test("C7.4 the new project dialog keeps the form and creation command after a failed request", async ({
  page,
}) => {
  const diagnostic = "The workspace is read-only.";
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
  await expect(bar.getByText("Could not create the project.", { exact: true })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Details" }).click();
  await expect(bar.getByText(diagnostic, { exact: true })).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("Spectroscopy");
  await expect(dialog.getByRole("button", { name: "Create project" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeInViewport();
});
