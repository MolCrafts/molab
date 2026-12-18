import { expect, test } from "@playwright/test";

// The lab project the mocks carry (mocks/db/distil.ts): real runs and metrics.
const METRICS = "/projects/01a274ba-c39c-7ec2-9020-b6aaf6accf28/metrics";

test.describe("Project · Metrics", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a saved view lays one row per system out under the overlay chart", async ({ page }) => {
    await page.goto(METRICS);
    await expect(page.getByRole("tab", { name: "Metrics" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const toolbar = page.getByRole("toolbar", { name: "Metrics view" });
    await expect(toolbar.getByRole("combobox", { name: "View" })).toHaveText("PEO size scan");
    await expect(toolbar.getByRole("combobox", { name: "Rows by" })).toHaveText("system");
    await expect(toolbar.getByRole("switch", { name: "Shared x" })).not.toBeChecked();
    await expect(toolbar.getByRole("button", { name: "Readers 5" })).toBeVisible();

    await expect(page.getByRole("region", { name: "eval F RMSE (meV/Å)" })).toBeVisible();
    const rows = page.getByRole("region", { name: "Rows by system" });
    for (const system of ["peo_dp5_n4", "peo_dp25_n4", "peo_dp25_n25"])
      await expect(rows.getByText(system, { exact: true })).toBeVisible();
    await expect(rows.getByRole("link", { name: "6852172" })).toBeVisible();
    await expect(rows.getByRole("link", { name: "6825291" })).toBeVisible();
    // Every system's charts draw: each row has a density and an F RMSE plot.
    await expect(rows.getByText(/series in this run/)).toHaveCount(0);
    await expect(rows.locator("canvas, svg.marks")).toHaveCount(6);

    // The superseded size is planned: no run yet, adopt one from a terminal.
    await expect(rows.getByText("Not adopted into molab yet")).toBeVisible();
    await rows.getByRole("button", { name: "Adopt run…" }).click();
    const dialog = page.getByRole("dialog", { name: /Adopt a run for peo_dp25_n10/ });
    await expect(
      dialog.getByText(/molab runs adopt RUN -p distil-mace-les -e peo-gen0/),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
  });

  test("Shared x is saved into the project's views", async ({ page }) => {
    await page.goto(METRICS);
    const shared = page.getByRole("switch", { name: "Shared x" });
    await expect(page.getByRole("region", { name: "Rows by system" })).toBeVisible();
    const put = page.waitForRequest(
      (request) => request.method() === "PUT" && request.url().endsWith("/metrics-views"),
    );
    await shared.click();
    const body = (await put).postDataJSON() as { views: { name: string; sharedX: boolean }[] };
    expect(body.views).toEqual([expect.objectContaining({ name: "PEO size scan", sharedX: true })]);
    await expect(shared).toBeChecked();
  });

  test("Readers lists every reader, tests one and spells the add command", async ({ page }) => {
    await page.goto(METRICS);
    await page.getByRole("button", { name: "Readers 5" }).click();
    const list = page.getByRole("list", { name: "Readers" });
    await expect(list.getByRole("listitem")).toHaveCount(5);
    const molab = list.getByRole("listitem").filter({ hasText: "molab metrics" });
    await expect(molab).toContainText("Built-in");
    await expect(molab).toContainText("24 files");
    const edr = list.getByRole("listitem").filter({ hasText: "gromacs_edr" });
    await expect(edr).toContainText("molpy");
    await expect(edr).toContainText("0 files");
    const mdLog = list.getByRole("listitem").filter({ hasText: "md_log" });
    await expect(mdLog).toContainText("61 files · 42 unreadable");

    await page.getByRole("button", { name: "Actions for md_log" }).click();
    await page.getByRole("menuitem", { name: "Test on matching files" }).click();
    const result = page.getByRole("region", { name: "Test result for md_log" });
    await expect(result).toContainText("19 of 61 files read.");
    await expect(result).toContainText("42 files could not be read");

    const add = page.getByRole("region", { name: "Add a reader" });
    await add.getByRole("textbox", { name: "Python file" }).fill("work/readers/lammps_thermo.py");
    await add.getByRole("textbox", { name: "Class" }).fill("Thermo");
    await add.getByRole("textbox", { name: "Files it reads" }).fill("**/run.log");
    await expect(add.getByText("**/run.log is already read by md_log.")).toBeVisible();
    await expect(
      add.getByText(
        "molab project readers add work/readers/lammps_thermo.py:Thermo --name lammps_thermo --pattern '**/run.log' -p distil-mace-les",
      ),
    ).toBeVisible();
  });
});
