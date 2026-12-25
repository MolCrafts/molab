import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { attempt, run } from "./__fixtures__/runs";
import { ExperimentMetrics } from "./ExperimentMetrics";
import { ExperimentOverview } from "./ExperimentOverview";
import { ExperimentParams } from "./ExperimentParams";
import { ExperimentRuns, type RunsNarrowing } from "./ExperimentRunsPanel";
import { factsOf } from "./experimentOverviewModel";
import { UnboundWorkflow } from "./UnboundWorkflow";

afterEach(cleanup);

const NOW = Date.parse("2026-12-18T12:00:00Z");

const experiment: ExperimentSummary = {
  id: "e",
  name: "peo-gen0",
  path: "projects/p/experiments/e",
  status: "succeeded" as ExperimentSummary["status"],
  summary: "",
  workflowFile: null,
  updatedAt: "2026-12-18T10:00:00Z",
  projectId: "p",
  parameterSpace: null,
  workflowSource: null,
} as unknown as ExperimentSummary;

const monitor = (
  job: string,
  system: string,
  status: string,
  extra: Partial<RunSummary> = {},
): RunSummary =>
  run(
    `job=${job}_kind=train-monitor_system=${system}`,
    { job, kind: "train-monitor", system, min_step: 1000000, tol: 0.1 },
    [attempt("e01", status, "2026-12-17T08:00:00Z", "2026-12-17T10:00:00Z")],
    extra,
  );

const LAB: RunSummary[] = [
  monitor("6852172", "peo_dp5_n4", "succeeded"),
  monitor("6852861", "peo_dp25_n4", "succeeded"),
  monitor("6853500", "peo_dp5_n4", "interrupted", {
    attention: "open",
    supersededBy: {
      runId: "job=6852172_kind=train-monitor_system=peo_dp5_n4",
      status: "succeeded",
    },
  }),
  monitor("6853501", "peo_dp25_n4", "failed", {
    attention: "open",
    supersededBy: {
      runId: "job=6852861_kind=train-monitor_system=peo_dp25_n4",
      status: "succeeded",
    },
  }),
  monitor("6843334", "peo_dp5_n4", "failed", {
    attention: "resolved",
    resolution: { executionId: "e01", resolvedAt: "2026-12-18T09:00:00Z", resolvedBy: "you" },
  }),
  run(
    "job=6863741_kind=test-eval",
    { job: "6863741", kind: "test-eval", models: "peo_dp5_n4", step: 500000 },
    [attempt("e01", "succeeded", "2026-12-17T20:00:00Z", "2026-12-17T20:30:00Z")],
  ),
];

const frame = (node: ReactNode, route = "/") =>
  renderWorkbench(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}
    >
      <MemoryRouter initialEntries={[route]}>{node}</MemoryRouter>
    </QueryClientProvider>,
  );

const overview = (runs: RunSummary[], opened: string[] = []) =>
  frame(
    <ExperimentOverview
      runs={runs}
      facts={factsOf(runs, NOW)}
      onOpenRuns={(narrow) => opened.push(`runs:${JSON.stringify(narrow ?? {})}`)}
      onOpenRun={(runId) => opened.push(`open:${runId}`)}
      onOpenWorkflow={() => opened.push("workflow")}
      onRecordJob={() => opened.push("record")}
      onChanged={() => undefined}
    />,
  );

describe("ExperimentOverview", () => {
  it("reads Runs, Now, Wall time and Last activity", () => {
    overview(LAB);
    expect(screen.getByText("Runs")).toBeTruthy();
    expect(screen.getByText("Now")).toBeTruthy();
    expect(screen.getByText("Wall time")).toBeTruthy();
    expect(screen.getByText("Last activity")).toBeTruthy();
  });

  it("counts the outcome by status and opens Runs narrowed to a status", () => {
    const opened: string[] = [];
    overview(LAB, opened);
    const outcome = screen.getByRole("region", { name: "Outcome" });
    expect(within(outcome).getByText("6 runs, by status")).toBeTruthy();
    fireEvent.click(within(outcome).getAllByRole("button")[0] as HTMLElement);
    expect(opened.at(-1)).toMatch(/^runs:\{"status":"/);
  });

  it("lists the open set, superseded runs grouped with their reruns, resolved hidden", () => {
    overview(LAB);
    const attention = screen.getByRole("region", { name: "Needs attention" });
    expect(within(attention).getByText("2 open · 1 resolved")).toBeTruthy();
    expect(within(attention).getByText("2 superseded by a rerun")).toBeTruthy();
    expect(within(attention).getByRole("button", { name: "Mark 2 resolved" })).toBeTruthy();
    expect(within(attention).getAllByRole("button", { name: "Mark resolved" })).toHaveLength(2);
    expect(within(attention).getByText("Rerun 6852172")).toBeTruthy();
    expect(within(attention).queryByText("6843334")).toBeNull();
    fireEvent.click(within(attention).getByRole("button", { name: "Show resolved" }));
    expect(within(attention).getByText("6843334")).toBeTruthy();
    expect(within(attention).getByRole("button", { name: "Reopen" })).toBeTruthy();
  });

  it("marks only the ticked runs of a group", () => {
    overview(LAB);
    const attention = screen.getByRole("region", { name: "Needs attention" });
    fireEvent.click(
      within(attention).getAllByRole("checkbox", {
        name: /^Select train-monitor/,
      })[0] as HTMLElement,
    );
    expect(within(attention).getByRole("button", { name: "Mark 1 resolved" })).toBeTruthy();
  });

  it("has no primary button in its lists", () => {
    const { container } = overview(LAB);
    expect(container.querySelector(".fui-Button--primary, [data-appearance='primary']")).toBeNull();
  });

  it("groups runs by kind and hands the rest to Runs", () => {
    const opened: string[] = [];
    overview(LAB, opened);
    const groups = screen.getByRole("region", { name: "Run groups" });
    expect(within(groups).getByText("train-monitor")).toBeTruthy();
    fireEvent.click(within(groups).getByRole("button", { name: "Group Runs by kind" }));
    expect(opened.at(-1)).toBe('runs:{"group":"kind"}');
    const recent = screen.getByRole("region", { name: "Recent runs" });
    fireEvent.click(within(recent).getByRole("button", { name: "All 6 in Runs" }));
    expect(opened.at(-1)).toBe("runs:{}");
  });

  it("says how to start when nothing has run", () => {
    const opened: string[] = [];
    overview([], opened);
    expect(screen.getByRole("heading", { name: /No runs$/ })).toBeTruthy();
    expect(
      screen.getByText(
        "Nothing has run here yet. Run the workflow, or record a job that ran outside molab.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("molab run workflow.py")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Record a finished job…" }));
    expect(opened).toEqual(["record"]);
  });
});

const NO_NARROWING: RunsNarrowing = {
  filter: "",
  statuses: [],
  kind: null,
  system: null,
  group: null,
};

const Where = (): JSX.Element => {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}`}</output>;
};

const runsTable = (runs: RunSummary[], narrowing: Partial<RunsNarrowing> = {}) =>
  frame(
    <Routes>
      <Route
        path="*"
        element={
          <>
            <ExperimentRuns
              runs={runs}
              facts={factsOf(runs, NOW)}
              narrowing={{ ...NO_NARROWING, ...narrowing }}
              onNarrowingChange={() => undefined}
              experimentName={(id) => (id === "e" ? "peo-gen0" : "gen0")}
              onPreview={() => undefined}
              onOpen={() => undefined}
              onOpenMetrics={() => undefined}
            />
            <Where />
          </>
        }
      />
    </Routes>,
  );

describe("ExperimentRuns", () => {
  it("lists every run with its job, attempts, duration and finish", () => {
    runsTable(LAB);
    const table = screen.getByRole("table", { name: "Runs" });
    expect(within(table).getAllByRole("row")).toHaveLength(LAB.length + 1);
    for (const name of ["Run", "Job", "Attempts", "Duration", "Finished"]) {
      expect(within(table).getByRole("columnheader", { name: new RegExp(name) })).toBeTruthy();
    }
    expect(
      screen.getByPlaceholderText("Filter runs, e.g. kind:train-monitor system:peo_dp25_n4"),
    ).toBeTruthy();
  });

  it("narrows by the status checkboxes", () => {
    runsTable(LAB, { statuses: ["failed"] });
    const table = screen.getByRole("table", { name: "Runs" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
  });

  it("opens the ticked runs in Metrics, comparing them", () => {
    runsTable(LAB);
    const boxes = screen.getAllByRole("checkbox", { name: /^Select train-monitor/ });
    fireEvent.click(boxes[0] as HTMLElement);
    fireEvent.click(boxes[1] as HTMLElement);
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Compare 2 in Metrics" }));
    expect(screen.getByTestId("where").textContent).toMatch(
      /^\/projects\/p\/experiments\/e\/metrics\?compare=/,
    );
  });

  it("refuses to compare runs from two experiments and says why", () => {
    const other = run("x", { job: "6761217", kind: "train-monitor" }, undefined, {
      experimentId: "g",
    });
    runsTable([...LAB, other]);
    const boxes = screen.getAllByRole("checkbox", { name: /^Select train-monitor/ });
    // The first two of peo-gen0, and the run of the other experiment (finished first, so last).
    for (const box of [boxes[0], boxes[1], boxes.at(-1)]) fireEvent.click(box as HTMLElement);
    const compare = screen.getByRole("button", { name: /^Compare \d in Metrics/ });
    expect(compare.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getAllByText(/The selection spans/).length).toBeGreaterThan(0);
  });
});

describe("ExperimentMetrics", () => {
  it("compares the runs it names, with a removable chip each and Dismiss", () => {
    const facts = factsOf(LAB, NOW);
    const changes: (readonly string[])[] = [];
    frame(
      <ExperimentMetrics
        runs={LAB}
        facts={facts}
        compared={[facts[0]?.id ?? "", facts[1]?.id ?? ""]}
        onCompareChange={(ids) => changes.push(ids)}
      />,
    );
    expect(screen.getByRole("heading", { name: "Comparing 2 runs" })).toBeTruthy();
    expect(screen.getByText(/^Parameters that differ: /)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /^Remove / })[0] as HTMLElement);
    expect(changes.at(-1)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(changes.at(-1)).toEqual([]);
  });

  it("starts narrowed to the commonest kind", () => {
    frame(
      <ExperimentMetrics
        runs={LAB}
        facts={factsOf(LAB, NOW)}
        compared={[]}
        onCompareChange={() => undefined}
      />,
    );
    expect(screen.getByText("kind = train-monitor")).toBeTruthy();
    expect(screen.getByText("5 runs")).toBeTruthy();
    expect(screen.queryByText(/^Comparing/)).toBeNull();
  });
});

describe("ExperimentParams", () => {
  it("splits parameters, identifiers and keys set on one run", () => {
    const opened: string[] = [];
    frame(
      <ExperimentParams
        experiment={experiment}
        runs={LAB}
        facts={factsOf(LAB, NOW)}
        onGroupRuns={(key) => opened.push(`group:${key}`)}
        onFilterRuns={(filter) => opened.push(`filter:${filter}`)}
        onOpenRun={(id) => opened.push(`open:${id}`)}
        onSweep={() => undefined}
      />,
    );
    const parameters = screen.getByRole("region", { name: "Parameters" });
    expect(within(parameters).getByText("kind")).toBeTruthy();
    expect(within(parameters).getByText("system")).toBeTruthy();
    expect(within(parameters).getAllByText("5 train-monitor runs").length).toBeGreaterThan(0);
    fireEvent.click(within(parameters).getByRole("button", { name: "Group Runs by system" }));
    expect(opened).toEqual(["group:system"]);
    const identifier = screen.getByRole("region", { name: "Identifier" });
    expect(within(identifier).getByText("job")).toBeTruthy();
    expect(within(identifier).getByText("6 values across 6 runs")).toBeTruthy();
    const single = screen.getByRole("region", { name: "Set on one run" });
    expect(within(single).getByText("models")).toBeTruthy();
    expect(within(single).getByText("500k")).toBeTruthy();
  });
});

describe("UnboundWorkflow", () => {
  it("says how the runs got here and gives the Python that binds one", () => {
    frame(
      <UnboundWorkflow projectName="distil-mace-les" experimentName="peo-gen0" runCount={14} />,
    );
    expect(screen.getByRole("heading", { name: "No workflow bound yet" })).toBeTruthy();
    expect(
      screen.getByText(/This experiment's 14 runs were recorded without a workflow/),
    ).toBeTruthy();
    expect(screen.getByText(/exp\.define\(wf\)/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Workflow guide" })).toBeTruthy();
  });
});
