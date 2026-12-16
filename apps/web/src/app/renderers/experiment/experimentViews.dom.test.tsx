import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation, useSearchParams } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { AuthProvider } from "@/app/auth";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { attempt, grid, run } from "./__fixtures__/runs";
import { ExperimentOverview } from "./ExperimentOverview";
import { ExperimentRuns } from "./ExperimentRunsPanel";

afterEach(cleanup);

const experiment: ExperimentSummary = {
  id: "e",
  name: "Sweep",
  path: "projects/p/experiments/e",
  status: "succeeded" as ExperimentSummary["status"],
  summary: "",
  workflowFile: "workflow.py",
  updatedAt: "2026-03-01T12:00:00Z",
  projectId: "p",
  parameterSpace: { alpha: [1, 2, 10], mode: ["a", "b"] },
  workflowSource: null,
};

const frame = (node: ReactNode, route = "/") =>
  renderWorkbench(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}
    >
      <AuthProvider>
        <MemoryRouter initialEntries={[route]}>{node}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );

const overview = (runs: RunSummary[], opened: string[] = []) =>
  frame(
    <ExperimentOverview
      experiment={experiment}
      runs={runs}
      rows={[]}
      partial={false}
      hasWorkflow
      taskLabels={["build", "simulate"]}
      onOpenRuns={(filter) => opened.push(`runs:${filter ?? ""}`)}
      onPreviewRun={(runId) => opened.push(`preview:${runId}`)}
      onOpenRun={(runId) => opened.push(`open:${runId}`)}
      previewTargetOf={(runId) => ({ kind: "run", runId, projectId: "p", experimentId: "e" })}
      onOpenWorkflow={() => undefined}
      onNewRun={() => undefined}
    />,
  );

describe("ExperimentOverview", () => {
  it("draws the shared Overview with runs as its children", () => {
    overview(grid());
    const page = screen.getByRole("region", { name: "Experiment overview" });
    const tiles = within(page).getByRole("list", { name: "Headline" }).textContent ?? "";
    for (const part of ["Progress", "Wall time", "Last activity", "6 of 6"]) {
      expect(tiles).toContain(part);
    }
    // The verdict line is the status: it is not a tile again.
    expect(tiles).not.toContain("Status");
    expect(tiles).toContain("3 × 2 parameter grid");
    expect(within(page).getByRole("region", { name: "Runs" }).textContent).toContain(
      "6 · latest first",
    );
    // Nothing needs attention: the section is not drawn at all.
    expect(screen.queryByRole("region", { name: "Needs attention" })).toBeNull();
  });

  it("names the last run under Last activity in a caption the width of a timeline label", async () => {
    overview(grid());
    const tiles = within(screen.getByRole("region", { name: "Experiment overview" })).getByRole(
      "list",
      { name: "Headline" },
    );
    const item = within(tiles)
      .getAllByRole("listitem")
      .find((entry) => entry.textContent?.startsWith("Last activity"));
    // The value is the relative time; the caption under it names the run.
    const caption = [...(item?.querySelectorAll<HTMLElement>("[aria-describedby]") ?? [])].at(-1);
    expect(caption?.textContent).toBe("1 · a · 100");
    // The whole name is told on hover.
    fireEvent.pointerEnter(caption as HTMLElement);
    const tooltip = await screen.findByRole("tooltip", {}, { timeout: 2000 });
    expect(tooltip.textContent).toBe(caption?.textContent);
  });

  it("draws a two-parameter sweep as a status grid, one cell per run", () => {
    const opened: string[] = [];
    overview(grid(), opened);
    const table = screen.getByRole("table", { name: "Run status by mode and alpha" });
    const cells = within(table).getAllByRole("button", {
      name: /^mode [ab], alpha \d+ · Succeeded$/,
    });
    expect(cells).toHaveLength(6);
    fireEvent.click(cells[0] as HTMLElement);
    expect(opened[0]).toMatch(/^preview:r-/);
  });

  it("outlines the cell of a run that needed another attempt and lists it for attention", () => {
    const runs = grid().map((item) =>
      item.id === "r-1-a"
        ? run(item.id, item.parameters, [attempt("e01", "cancelled"), attempt("e02", "succeeded")])
        : item,
    );
    overview(runs);
    expect(
      screen.getByRole("button", {
        name: "mode a, alpha 1 · Succeeded · an earlier attempt stopped",
      }),
    ).toBeTruthy();
    const attention = screen.getByRole("region", { name: "Needs attention" });
    expect(attention.textContent).toContain("1 item");
    expect(attention.textContent).toContain("e01 cancelled, e02 succeeded");
  });

  it("has no status grid when one parameter varies", () => {
    overview([run("a", { alpha: 1 }), run("b", { alpha: 2 })]);
    expect(screen.queryByRole("table", { name: /^Run status by/ })).toBeNull();
  });

  it("names what varies, what is constant, the workflow and the revision", () => {
    overview(grid());
    const region = screen.getByRole("region", { name: "Definition" });
    const definition = region.textContent ?? "";
    expect(region.querySelector('[title="3 values"]')).not.toBeNull();
    expect(definition).toContain("steps");
    expect(definition).toContain("workflow.py · build → simulate");
    expect(definition).toContain("rev-1");
  });

  it("lists the latest runs and hands the rest to the Runs view", () => {
    const opened: string[] = [];
    overview(
      Array.from({ length: 9 }, (_unused, index) => run(`r${index}`, { alpha: index })),
      opened,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show all 9" }));
    expect(opened).toEqual(["runs:"]);
  });

  it("asks for the first run when nothing has run", () => {
    overview([]);
    expect(screen.getByText("No runs yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New run" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Needs attention" })).toBeNull();
  });
});

/** The viewer's URL wiring, as ExperimentViewer has it: filter, param and value in the query. */
const RunsHarness = ({ runs }: { runs: RunSummary[] }) => {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const set = (entries: Record<string, string | null>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(entries)) {
          if (value === null || value === "") next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true },
    );
  return (
    <>
      <output aria-label="Location">{location.search}</output>
      <ExperimentRuns
        runs={runs}
        experimentId="e"
        filter={params.get("filter") ?? ""}
        onFilterChange={(filter) => set({ filter })}
        parameter={params.get("param")}
        value={params.get("value")}
        onParameterChange={(param, value) => set({ param, value: param ? value : null })}
        onNewRun={() => undefined}
        onPreview={() => undefined}
        onOpen={() => undefined}
        compareDisabledReason={null}
        onCompare={() => undefined}
        onChanged={() => undefined}
      />
    </>
  );
};

const runsView = (runs: RunSummary[], route = "/") => frame(<RunsHarness runs={runs} />, route);

const tableRows = (): string[] =>
  within(screen.getByRole("table", { name: "Runs" }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.getAttribute("aria-label") ?? "");

const pick = async (name: string, option: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("combobox", { name }));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("option", { name: option }));
  });
};

describe("ExperimentRuns", () => {
  it("draws the shared Explore panel beside the runs table", () => {
    runsView(grid());
    expect(screen.getByText("6 of 6 shown")).toBeTruthy();
    expect(screen.getAllByRole("searchbox", { name: "Filter runs" })).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: "Plot alpha = 1" })).toBeTruthy();
    expect(tableRows()).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Compact rows" })).toBeTruthy();
  });

  it("opens on the runs a link's filter names", () => {
    const runs = grid().map((item) =>
      item.id === "r-2-a" ? run(item.id, item.parameters, [attempt("e01", "failed")]) : item,
    );
    runsView(runs, "/?filter=status:failed");
    expect(screen.getByText("1 of 6 shown")).toBeTruthy();
    expect(tableRows()).toHaveLength(1);
  });

  it("narrows by a parameter and a value, with the text, and keeps both in the URL", async () => {
    runsView(grid());
    await pick("Parameter", "mode");
    await pick("Value", "b");
    expect(screen.getByRole("status", { name: "Location" }).textContent).toBe(
      "?param=mode&value=b",
    );
    expect(tableRows()).toHaveLength(3);

    fireEvent.change(screen.getByRole("searchbox", { name: "Filter runs" }), {
      target: { value: "alpha:10" },
    });
    expect(tableRows()).toHaveLength(1);
    const search = new URLSearchParams(
      screen.getByRole("status", { name: "Location" }).textContent ?? "",
    );
    expect(search.get("param")).toBe("mode");
    expect(search.get("value")).toBe("b");
    expect(search.get("filter")).toBe("alpha:10");

    await pick("Value", "All");
    expect(tableRows()).toHaveLength(2);
    expect(
      new URLSearchParams(screen.getByRole("status", { name: "Location" }).textContent ?? "").has(
        "value",
      ),
    ).toBe(false);
  });

  it("restores the parameter filter from a link", () => {
    runsView(grid(), "/?param=alpha&value=2");
    expect(tableRows()).toHaveLength(2);
    expect(screen.getByText("alpha = 2")).toBeTruthy();
  });

  it("offers the X axis, the colour and the series in Plots", () => {
    runsView(grid());
    fireEvent.click(screen.getByRole("button", { name: "Plots" }));
    expect(screen.getByRole("group", { name: "X axis" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Color" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "6 ticked" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Read series" })).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Runs" })).toBeNull();
  });
});
