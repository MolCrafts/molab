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

test("the run page has five views and the attempt at the right of the tab bar", async ({
  page,
}) => {
  await page.goto(STOPPED);
  const views = page
    .getByRole("tablist")
    .filter({ has: page.getByRole("tab", { name: "Overview", exact: true }) });
  const tabs = views.getByRole("tab");
  await expect(tabs).toHaveCount(5);
  for (const [index, name] of [
    "Overview",
    "Metrics",
    "Parameters",
    /^Files\W*5$/,
    /^Attempts\W*2$/,
  ].entries())
    await expect(tabs.nth(index)).toHaveAccessibleName(name);
  const picker = page.getByRole("button", { name: /Attempt e02 · latest/ });
  await expect(picker).toBeVisible();
  const [bar, attempt] = [await views.boundingBox(), await picker.boundingBox()];
  expect(attempt && bar && attempt.x > bar.x + bar.width / 2).toBe(true);
  // The folded views are gone: an old link opens Overview.
  for (const gone of ["monitor", "artifacts", "assets", "molplot", "molvis", "molq"]) {
    await page.goto(`${STOPPED}?tab=${gone}`);
    await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  }
});

test("Overview of a stopped run: readouts, its reason, Continue training, no chart", async ({
  page,
}) => {
  await page.goto(STOPPED);
  const strip = page.getByLabel("Run readouts");
  await expect(strip.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(strip.getByText("Not converged")).toBeVisible();
  await expect(strip.getByText("sum of 2 attempts")).toBeVisible();
  await expect(strip.getByText("per seed")).toBeVisible();
  await expect(page.getByText(/^Stopped at step 500.000: eval F RMSE fell/).first()).toBeVisible();
  await expect(page.locator("main canvas, main .vega-embed")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue training…" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Attempts" }).getByRole("listitem")).toHaveCount(2);
  await shoot(page, "r-ov");
  await page.getByRole("button", { name: "Open Metrics" }).click();
  await expect(page.getByRole("tab", { name: "Metrics" })).toHaveAttribute("aria-selected", "true");
});

test("Overview of an interrupted run: cause, supersession, Mark resolved and Undo", async ({
  page,
}) => {
  await page.goto(INTERRUPTED);
  const banner = page.getByRole("region", { name: "Interrupted, attempt e01" });
  await expect(banner.getByText(/^Lost contact after step/)).toBeVisible();
  await expect(
    banner.getByText(/^Superseded: rerun 6853500 with the same parameters/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Resume from step 70.000…$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open rerun 6853500" })).toBeVisible();
  await shoot(page, "r-int");
  await page.getByRole("button", { name: "Mark resolved" }).click();
  await expect(banner.getByText("Resolved by you, just now")).toBeVisible();
  await shoot(page, "st-resolve2");
  await banner.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Mark resolved" })).toBeVisible();
});

test("Overview of a failed, running and queued run", async ({ page }) => {
  await page.goto(FAILED);
  await expect(page.getByRole("region", { name: "Failed, attempt e01" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Log tail" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open rerun 6835667–71" })).toBeVisible();
  await shoot(page, "r-fail");

  await page.clock.install({ time: new Date("2026-12-17T11:50:00Z") });
  await page.goto(RUNNING);
  await expect(
    page.getByText(/^At step 455.001 of 500.000\. The stop rule is checked/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel run…" })).toBeVisible();
  await shoot(page, "r-run2");
  await page.getByRole("button", { name: "Cancel run…" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Cancel e01?" });
  await dialog.getByRole("button", { name: "Keep running" }).click();
  await expect(dialog).toBeHidden();
});

test("Overview of a queued run says what it waits for", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T17:40:00Z") });
  await page.goto(QUEUED);
  await expect(
    page.getByText(/^Waiting for resources: the scheduler has not started any of the 5 jobs/),
  ).toBeVisible();
  await shoot(page, "r-q2");
});

test("Metrics: train and eval on one panel per quantity, with axis toggles", async ({ page }) => {
  await page.goto(`${STOPPED}?tab=metrics`);
  const force = page.getByRole("region", { name: "F RMSE (meV/Å)" });
  await expect(force).toBeVisible();
  await expect(force.getByText("train ± sd")).toBeVisible();
  await expect(force.getByText("eval ± sd")).toBeVisible();
  await expect(
    page.getByRole("group", { name: "x axis" }).getByRole("button", { name: "Step" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("group", { name: "RMSE axis" })
    .getByRole("button", { name: "Linear" })
    .click();
  await shoot(page, "r-met");
  // A run with no metric source says where metrics come from.
  await page.goto(`${FAILED}?tab=metrics`);
  await expect(page.getByRole("heading", { name: "No metrics for this run" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a reader…" })).toBeVisible();
  await shoot(page, "states-metrics-empty");
});

test("Parameters: baseline note, varies tags with their set, identity with copy", async ({
  page,
}) => {
  await page.goto(`${STOPPED}?tab=parameters`);
  await expect(page.getByText(/^Same parameters as/)).toContainText("6843334 except the job id");
  const params = page.getByRole("region", { name: "Parameters" });
  await expect(params.getByText("varies")).toHaveCount(3);
  await expect(params.getByText(/^of 100.000, 500.000, 2.000.000$/)).toBeVisible();
  const identity = page.getByRole("region", { name: "Identity" });
  for (const name of ["Run id", "Definition", "Experiment revision", "Created", "Inputs"])
    await expect(identity.getByText(name, { exact: true })).toBeVisible();
  await expect(identity.getByRole("button", { name: /copy/i })).toHaveCount(3);
  await shoot(page, "r-par");
});

test("Files: product first, the attempt's files, the log, an earlier attempt on demand", async ({
  page,
}) => {
  await page.goto(`${STOPPED}?tab=files`);
  const files = page.getByRole("navigation", { name: "Run files" });
  await expect(files.getByText("Product", { exact: true })).toBeVisible();
  await expect(files.getByText("peo_dp25_n4-teacher-md-and-training.png")).toBeVisible();
  const attempt = files.getByRole("region", { name: "Attempt e02 files" });
  await expect(attempt.getByRole("button")).toHaveCount(4);
  await expect(attempt.getByRole("button").first()).toContainText("stdout.log");
  await expect(page.getByRole("heading", { name: "stdout.log" })).toBeVisible();
  await expect(page.getByText(/not converged; last eval step 500000/)).toBeVisible();
  await shoot(page, "r-fil");
  await files.getByRole("button", { name: "Show e01 files" }).click();
  await expect(files.getByRole("region", { name: "Attempt e01 files" })).toBeVisible();
  // Open log from Attempts lands on that attempt's log.
  await page.getByRole("tab", { name: /^Attempts/ }).click();
  await page.getByRole("button", { name: "Open log of e01" }).click();
  await expect(page.getByText(/attempt e01$/)).toBeVisible();
});

test("Attempts: newest first with times and mode, and the state's action", async ({ page }) => {
  await page.goto(`${STOPPED}?tab=attempts`);
  await expect(page.getByRole("heading", { name: "2 attempts" })).toBeVisible();
  const rows = page.getByRole("list", { name: "Attempts" }).getByRole("listitem");
  await expect(rows.first()).toContainText("e02");
  await expect(rows.first()).toContainText("mode resume");
  await expect(rows.nth(1)).toContainText("mode initial");
  await expect(page.getByRole("button", { name: "Continue training…" })).toBeVisible();
  await shoot(page, "r-att");
});

for (const [state, mode] of [
  ["confirm", null],
  ["submitting", "hang"],
  ["failed", "refuse"],
] as const) {
  test(`Resume dialog: ${state}`, async ({ page }) => {
    if (mode) await holdSubmit(page, mode);
    await page.goto(INTERRUPTED);
    await page.getByRole("button", { name: /^Resume from step/ }).click();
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
