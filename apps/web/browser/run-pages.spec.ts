import { expect, type Page, test } from "@playwright/test";

/**
 * The run pages of the redesign (frames r-ov, r-int, r-run2, r-q2, r-fail,
 * r-met, r-par, r-fil, r-att, r-res, States), against the distil-mace-les
 * runs the mock carries from the real lab workspace.
 */

// distil-mace-les · peo-gen0 as the lab recorded it, and the state examples (mocks/db/distilMaceLes.ts).
const peo =
  "/projects/01a274ba-c39c-7ec2-9020-b6aaf6accf28/experiments/01a27e63-3823-7cfc-8432-cd1975d6f65e/runs";
const states = "/projects/state-examples/experiments/state-examples-peo-gen0/runs";
const STOPPED = `${peo}/01a283a3-fe59-75f7-b469-71646efab807`; // train-monitor 6852861
const INTERRUPTED = `${peo}/01a28142-a3c6-7d8c-8312-2b00fb5b16b1`; // train-monitor 6843335
const FAILED = `${peo}/01a27fef-794b-7ff4-924e-6624bd375b2a`; // teacher-md 6835190–95
const RUNNING = `${states}/01a283a3-fe59-75f7-b469-71646efab807-running`;
const QUEUED = `${states}/01a27ff1-03d8-7900-8704-6ee20b20dcc6-queued`;

const shots = process.env.MOLAB_RUN_SHOTS;

const shoot = async (page: Page, name: string): Promise<void> => {
  if (!shots) return;
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/${name}-${theme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
};

/** Answer the attempt-create POST in the page: never (submitting) or with a refusal. */
const holdSubmit = (page: Page, mode: "hang" | "refuse") =>
  page.addInitScript((mode) => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      if (method === "POST" && url.pathname.endsWith("/executions"))
        return mode === "hang"
          ? new Promise<Response>(() => undefined)
          : Promise.resolve(
              Response.json(
                { detail: "sbatch: error: Batch job submission failed: Invalid account" },
                { status: 502 },
              ),
            );
      return fetch(input, init);
    };
  }, mode);

test.use({ viewport: { width: 1440, height: 900 }, timezoneId: "Europe/Stockholm" });

test("the run page's views, plugin tabs last", async ({ page }) => {
  await page.goto(STOPPED);
  await expect(page.getByRole("tablist", { name: "Views" }).getByRole("tab")).toHaveCount(9);
  for (const [index, name] of [
    "Overview",
    "Metrics",
    "Workflow",
    "Parameters",
    "Files",
    "Attempts",
    "MolPlot",
    "MolVis",
    "Molq",
  ].entries())
    await expect(
      page.getByRole("tablist", { name: "Views" }).getByRole("tab").nth(index),
    ).toHaveAccessibleName(name);
});

test("Overview of a stopped run says why and links to the attempt's log", async ({ page }) => {
  await page.goto(STOPPED);
  await expect(page.getByRole("region", { name: "Needs attention" })).toContainText(
    /Stopped at step 500.000: eval F RMSE fell/,
  );
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  const attempts = page.getByRole("region", { name: "Attempts" });
  await expect(attempts.getByRole("button")).toHaveText(["e02", "e01"]);
  await shoot(page, "r-ov");
  await page.getByRole("button", { name: "Open log" }).click();
  await expect(page.getByRole("tab", { name: "Files" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "stdout.log" })).toBeVisible();
});

test("Overview of an interrupted run: cause, supersession, Mark resolved and Undo", async ({
  page,
}) => {
  await page.goto(INTERRUPTED);
  const open = page.getByRole("region", { name: "Needs attention" });
  await expect(open).toContainText("Lost contact after step");
  await expect(open).toContainText("Superseded: rerun 6853500 with the same parameters");
  await expect(page.getByRole("button", { name: "Open rerun 6853500" })).toBeVisible();
  await shoot(page, "r-int");
  await open.getByRole("button", { name: "Mark resolved" }).click();
  const resolved = page.getByRole("region", { name: "Resolved" });
  await expect(resolved).toContainText("Resolved by you, just now");
  await shoot(page, "st-resolve2");
  await resolved.getByRole("button", { name: "Undo" }).click();
  await expect(open.getByRole("button", { name: "Mark resolved" })).toBeVisible();
});

test("Overview of a failed, running and queued run", async ({ page }) => {
  await page.goto(FAILED);
  await expect(page.getByRole("region", { name: "Needs attention" })).toContainText(
    "no exit recorded",
  );
  await expect(page.getByRole("region", { name: "Log" })).toContainText("teacher MD");
  await expect(page.getByRole("button", { name: "Open rerun 6835667–71" })).toBeVisible();
  await shoot(page, "r-fail");

  await page.goto(RUNNING);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await shoot(page, "r-run2");
  const dialog = page.getByRole("alertdialog", { name: "Cancel e01?" });
  await dialog.getByRole("button", { name: "Keep running" }).click();
  await expect(dialog).toBeHidden();

  await page.goto(QUEUED);
  await expect(page.getByRole("region", { name: "Attempts" })).toContainText("e01");
  await expect(page.getByText("Queued", { exact: true }).first()).toBeVisible();
  await shoot(page, "r-q2");
});

test("Metrics: train and eval share a chart; a run without metrics says where they come from", async ({
  page,
}) => {
  await page.goto(`${STOPPED}?tab=metrics`);
  await expect(page.getByRole("list", { name: "Series" }).getByRole("listitem")).toHaveText([
    "train",
    "eval",
  ]);
  const force = page.getByRole("region", { name: "F_RMSE (meV/Å)", exact: true });
  await expect(force.locator("canvas.marks, svg.marks")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Step", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Time", exact: true }).click();
  await expect(page.getByRole("button", { name: "Time", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(force.locator("canvas.marks, svg.marks")).toBeVisible({ timeout: 20_000 });
  await shoot(page, "r-met");
  await page.goto(`${FAILED}?tab=metrics`);
  await expect(page.getByRole("heading", { name: "No metrics for this run" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a reader…" })).toBeVisible();
  await shoot(page, "states-metrics-empty");
});

test("Parameters: what this run set, who else used it, and what it left unset", async ({
  page,
}) => {
  await page.goto(`${STOPPED}?tab=parameters`);
  const table = page.getByRole("table", { name: "Parameters" });
  const step = table.getByRole("row", { name: /^min_step/ });
  await expect(step.getByRole("cell")).toHaveText([
    "min_step",
    "500000",
    "3",
    /100000.*2000000/,
    "",
  ]);
  await expect(table.locator("tbody tr")).toHaveCount(6);
  await page.getByRole("button", { name: "Not set 5" }).click();
  await expect(table.getByRole("row", { name: /^hardware/ })).toBeVisible();
  await expect(step).toHaveCount(0);
  await shoot(page, "r-par");
});

test("Files: the attempt's log opens first, and another attempt on demand", async ({ page }) => {
  await page.goto(`${STOPPED}?tab=files`);
  const files = page.getByRole("tree", { name: "Files" });
  await expect(files.getByRole("treeitem", { name: /^metrics\.mlp\.jsonl/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "stdout.log" })).toBeVisible();
  await expect(page.getByText(/not converged; last eval step 500000/)).toBeVisible();
  await shoot(page, "r-fil");
  const attempt = page.getByRole("combobox", { name: "Attempt" });
  await expect(attempt).toHaveText("e02");
  await attempt.click();
  await page.getByRole("option", { name: "e01" }).click();
  await expect(attempt).toHaveText("e01");
  await expect(page.getByText(/not converged; last eval step 500000/)).toHaveCount(0);
});

test("Attempts: newest first, what each started from, and its log", async ({ page }) => {
  await page.goto(`${STOPPED}?tab=attempts`);
  const rows = page.getByRole("table", { name: "Attempts" }).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(/e02.*Stopped.*e01/);
  await expect(rows.nth(1)).toContainText(/e01.*Cancelled.*the beginning/);
  await rows.nth(1).getByRole("button", { name: "e01" }).click();
  await shoot(page, "r-att");
  await page.getByRole("region", { name: "e01" }).getByRole("button", { name: "Open log" }).click();
  // The log it opens belongs to that attempt.
  await expect(page.getByRole("combobox", { name: "Attempt" })).toHaveText("e01");
});

for (const [state, mode] of [
  ["confirm", null],
  ["submitting", "hang"],
  ["failed", "refuse"],
] as const) {
  test(`Resume dialog: ${state}`, async ({ page }) => {
    if (mode) await holdSubmit(page, mode);
    await page.goto(INTERRUPTED);
    await page.getByRole("button", { name: "Resume" }).click();
    const dialog = page.getByRole("alertdialog", { name: /^Resume from step 70.000\?$/ });
    await expect(dialog.getByText(/^molab submits a new attempt for/)).toBeVisible();
    await expect(dialog.getByText(/^Rerun 6853500 already reached step 100.000/)).toBeVisible();
    const submit = dialog.getByRole("button", { name: "Submit attempt e02" });
    if (mode) await submit.click();
    if (state === "submitting") {
      await expect(dialog.getByRole("status")).toContainText("Submitting to");
      await expect(dialog.getByRole("button", { name: "Submitting…" })).toBeDisabled();
    }
    if (state === "failed") {
      await expect(dialog.getByText("Not submitted")).toBeVisible();
      await dialog.getByRole("button", { name: "Show scheduler message" }).click();
      await expect(dialog.getByText(/Invalid account/)).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Try again" })).toBeEnabled();
    }
    await shoot(page, `r-res-${state}`);
  });
}
