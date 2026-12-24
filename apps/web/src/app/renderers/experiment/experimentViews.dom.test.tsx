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
import { ExperimentRuns } from "./ExperimentRunsPanel";
import type { RunsNarrowing } from "./RunsBar";
import { factsOf } from "./runFacts";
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
      facts={factsOf(runs, NOW)}
      onOpenRuns={(status) => opened.push(`runs:${status}`)}
      onOpenRun={(runId) => opened.push(`open:${runId}`)}
      onResume={(fact) => opened.push(`resume:${fact.id}`)}
      onOpenWorkflow={() => opened.push("workflow")}
      onRecordJob={() => opened.push("record")}
      onChanged={() => undefined}
    />,
  );

describe("ExperimentOverview", () => {
  it("counts the open trouble and leaves out what was resolved", () => {
    const opened: string[] = [];
    overview(LAB, opened);
    const attention = screen.getByRole("region", { name: "Needs attention" });
    expect(attention.textContent).toContain("1 ended with an error");
    expect(attention.textContent).toContain("1 lost its process");
    fireEvent.click(within(attention).getByRole("button", { name: "Show" }));
    fireEvent.click(within(attention).getByRole("button", { name: "Resume" }));
    expect(opened).toEqual([
      "runs:failed",
      "resume:job=6853500_kind=train-monitor_system=peo_dp5_n4",
    ]);
  });

  it("lists what is running and opens it", () => {
    const opened: string[] = [];
    const live = run("live", { temperature: 1.5 }, [
      attempt("e01", "running", "2026-12-18T11:59:00Z", null),
    ]);
    overview([...LAB, live], opened);
    const running = screen.getByRole("region", { name: "Running now" });
    fireEvent.click(within(running).getByRole("button"));
    expect(opened).toEqual(["open:live"]);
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
              experimentName="peo-gen0"
              onPreview={() => undefined}
              onOpen={() => undefined}
              onChanged={() => undefined}
            />
            <Where />
          </>
        }
      />
    </Routes>,
  );

describe("ExperimentRuns", () => {
  const shownRuns = (): number =>
    within(screen.getByRole("table", { name: "Runs" })).getAllByRole("checkbox", {
      name: /^Select (?!every)/,
    }).length;

  it("narrows by status, kind and the filter text together", () => {
    runsTable(LAB, { statuses: ["succeeded"], kind: "train-monitor", filter: "system:peo_dp5_n4" });
    expect(shownRuns()).toBe(1);
  });

  it("counts statuses over what the filter leaves, not over what the statuses leave", () => {
    runsTable(LAB, { statuses: ["failed"] });
    expect(screen.getByRole("button", { name: "Interrupted, 1" })).toBeTruthy();
    expect(shownRuns()).toBe(LAB.filter((entry) => entry.status === "failed").length);
  });

  it("opens the ticked runs in Metrics, comparing exactly them", () => {
    runsTable(LAB);
    const boxes = screen.getAllByRole("checkbox", { name: /^Select .*train-monitor/ });
    fireEvent.click(boxes[0] as HTMLElement);
    fireEvent.click(boxes[1] as HTMLElement);
    expect(screen.getByRole("button", { name: "2 selected" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open in Metrics" }));
    const where = new URL(screen.getByTestId("where").textContent ?? "", "http://x");
    expect(where.pathname).toBe("/projects/p/experiments/e/metrics");
    expect(where.searchParams.get("compare")?.split(",")).toHaveLength(2);
  });

  it("ticks every run of a group with the group's box", () => {
    runsTable(LAB, { group: "kind" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Select kind test-eval" }));
    expect(screen.getByRole("button", { name: "1 selected" })).toBeTruthy();
  });
});

describe("ExperimentMetrics", () => {
  it("compares the runs it names, each removable, and goes back to all of them", () => {
    const facts = factsOf(LAB, NOW);
    const changes: (readonly string[])[] = [];
    frame(
      <ExperimentMetrics
        writeDeniedReason={null}
        projectId="p"
        runs={LAB}
        facts={facts}
        compared={[facts[0]?.id ?? "", facts[1]?.id ?? ""]}
        onCompareChange={(ids) => changes.push(ids)}
      />,
    );
    expect(screen.getByRole("heading", { name: "Comparing 2 runs" })).toBeTruthy();
    const tags = within(screen.getByRole("toolbar", { name: "Compared runs" }));
    fireEvent.click(tags.getAllByRole("button")[0] as HTMLElement);
    expect(changes.at(-1)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Show all runs" }));
    expect(changes.at(-1)).toEqual([]);
  });

  it("starts narrowed to the commonest kind", () => {
    frame(
      <ExperimentMetrics
        writeDeniedReason={null}
        projectId="p"
        runs={LAB}
        facts={factsOf(LAB, NOW)}
        compared={[]}
        onCompareChange={() => undefined}
      />,
    );
    expect(screen.getByText(/^5 of 6 runs/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filter runs" }));
    expect(screen.getByRole("checkbox", { name: "train-monitor", checked: true })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "test-eval", checked: false })).toBeTruthy();
  });
});

describe("ExperimentParams", () => {
  it("opens a key in the pane, and its runs grouped or filtered by it", () => {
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
    fireEvent.click(screen.getByRole("button", { name: "system" }));
    const pane = screen.getByRole("region", { name: "system" });
    fireEvent.click(within(pane).getByRole("button", { name: "Group runs by this" }));
    fireEvent.click(within(pane).getByRole("button", { name: "Show runs" }));
    expect(opened).toEqual(["group:system", "filter:system:peo_dp5_n4,peo_dp25_n4"]);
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
