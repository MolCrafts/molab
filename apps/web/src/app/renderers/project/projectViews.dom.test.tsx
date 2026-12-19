import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { attemptMetricsQueryOptions } from "@/app/state/attemptMetricsQuery";
import type { ExperimentSummary } from "@/app/types";
import { listMetricReaderContributions } from "@/lib/contribution-runtime";
import { ProjectExperiments } from "./ProjectExperiments";
import { ProjectKnowledge } from "./ProjectKnowledge";
import { ProjectOverview } from "./ProjectOverview";

afterEach(cleanup);

const wrap = (
  node: ReactNode,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) =>
  renderWorkbench(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );

const experiment = (id: string, name: string): ExperimentSummary => ({
  id,
  name,
  path: `projects/p/experiments/${id}`,
  status: "succeeded" as ExperimentSummary["status"],
  summary: "",
  workflowFile: "workflow.py",
  updatedAt: "2026-11-02T00:00:00Z",
  projectId: "p",
  parameterSpace: {},
  workflowSource: null,
});

const row = (
  id: string,
  experimentId: string,
  status: string,
  extra: Partial<WorkspaceRunRow> = {},
  execution: Record<string, unknown> = {},
): WorkspaceRunRow =>
  ({
    id,
    name: id,
    workspaceKey: "ws",
    path: `projects/p/experiments/${experimentId}/runs/${id}`,
    projectId: "p",
    projectName: "Project",
    experimentId,
    experimentName: experimentId === "a" ? "Alpha" : "Beta",
    definitionHash: `definition-${id}`,
    experimentRevisionId: "revision-1",
    inputs: [],
    targetHint: null,
    statusSummary: { total: 1, active: 0, notStarted: false, byStatus: {} },
    parameters: { kind: "teacher-md", system: `peo_${id}`, job: Number(id.replace(/\D/g, "")) },
    createdAt: "2026-11-02T00:00:00Z",
    attention: status === "failed" || status === "interrupted" ? "open" : null,
    ...extra,
    executions: [
      {
        executionId: "e01",
        runId: id,
        mode: "initial",
        status,
        createdAt: "2026-11-02T01:00:00Z",
        startedAt: "2026-11-02T01:00:00Z",
        finishedAt: "2026-11-02T01:30:00Z",
        durationSeconds: null,
        basedOnExecutionId: null,
        schedulerJobId: null,
        backend: null,
        ...execution,
      },
    ],
  }) as unknown as WorkspaceRunRow;

const NOW = Date.parse("2026-11-03T00:00:00Z");
const experiments = [experiment("a", "Alpha"), experiment("b", "Beta"), experiment("c", "Gamma")];
const rows = [
  row("r1", "a", "succeeded"),
  row("r2", "b", "failed", {
    supersededBy: { runId: "r1", jobLabel: "7001", status: "succeeded" },
  }),
  row("r3", "b", "interrupted", {
    attention: "resolved",
    resolution: { executionId: "e01", resolvedAt: "2026-11-02T12:00:00Z", resolvedBy: "you" },
  }),
];

const overview = (overrides: Partial<Parameters<typeof ProjectOverview>[0]> = {}) => {
  const calls = { resolved: [] as string[][], reopened: [] as string[], runs: [] as string[] };
  wrap(
    <ProjectOverview
      projectName="distil"
      experiments={experiments}
      rows={rows}
      loading={false}
      goal={{ title: "A potential that reproduces the teacher", relPath: "knowledges/goal.md" }}
      now={NOW}
      onOpenGoal={() => undefined}
      onOpenRun={(run) => calls.runs.push(run.id)}
      onOpenRunById={(id) => calls.runs.push(id)}
      onOpenRuns={() => undefined}
      onOpenExperiment={() => undefined}
      onNewExperiment={() => undefined}
      onResolve={async (items) => {
        calls.resolved.push(items.map((item) => item.run.id));
      }}
      onReopen={async (item) => {
        calls.reopened.push(item.run.id);
      }}
      {...overrides}
    />,
  );
  return calls;
};

describe("ProjectOverview", () => {
  it("reads the project: goal, readouts, the open set and one lane per run", () => {
    overview();
    expect(screen.getByRole("heading", { level: 1, name: "distil" })).toBeTruthy();
    expect(screen.getByText("A potential that reproduces the teacher")).toBeTruthy();
    expect(screen.getByLabelText("Project readouts").textContent).toContain(
      "3 experiments, 1 without runs",
    );
    const attention = screen.getByRole("region", { name: "Needs attention" });
    // A superseded failure stays open (owner decision 4); the resolved one is apart.
    expect(attention.textContent).toContain("1 open · 1 resolved");
    expect(within(attention).getByRole("list", { name: /superseded by a rerun/ })).toBeTruthy();
    expect(within(attention).getByText(/Rerun 7001/)).toBeTruthy();
    const timeline = screen.getByRole("region", { name: /Timeline/ });
    expect(
      within(timeline).getAllByRole("img", { name: /^teacher-md · peo_r\d .*: / }),
    ).toHaveLength(3);
    expect(within(timeline).getByText("No runs")).toBeTruthy();
  });

  it("lists a running run in flight with its step and steps/s from its latest metrics", () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const running = row(
      "r9",
      "a",
      "running",
      {
        parameters: {
          kind: "train-monitor",
          system: "peo_dp25_n25",
          min_step: 100000,
          job: 6843335,
        },
      },
      { finishedAt: null, lastActivityAt: "2026-11-02T23:00:00Z" },
    );
    const coords = { projectId: "p", experimentId: "a", runId: "r9", executionId: "e01" };
    // The key the hook reads: the readers registered so far (an earlier test may load molrs).
    const readerIds = listMetricReaderContributions().map((reader) => reader.id);
    client.setQueryData(attemptMetricsQueryOptions(coords, readerIds).queryKey, {
      sources: [],
      records: [
        { t: "scalar", k: "train/F_RMSE", s: 70_001, v: 420 },
        { t: "scalar", k: "speed/steps_per_s_per_seed", s: 70_001, v: 2.5 },
        { t: "scalar", k: "train/F_RMSE", s: 75_001, v: 400 },
        { t: "scalar", k: "speed/steps_per_s_per_seed", s: 75_001, v: 2.4417 },
      ],
    });
    wrap(
      <ProjectOverview
        projectName="distil"
        experiments={experiments}
        rows={[...rows, running]}
        loading={false}
        goal={null}
        now={NOW}
        onOpenGoal={() => undefined}
        onOpenRun={() => undefined}
        onOpenRunById={() => undefined}
        onOpenRuns={() => undefined}
        onOpenExperiment={() => undefined}
        onNewExperiment={() => undefined}
        onResolve={async () => undefined}
        onReopen={async () => undefined}
      />,
      client,
    );
    const flight = screen.getByRole("region", { name: "In flight" });
    const headers = within(flight)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent);
    expect(headers).toEqual(["Run", "Step", "steps/s", "Last heard"]);
    const cells = within(flight)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells.slice(1)).toEqual(["75\u2009001", "2.44", "1 h ago"]);
  });

  it("resolves a group and undoes a resolution", async () => {
    const calls = overview();
    const attention = screen.getByRole("region", { name: "Needs attention" });
    fireEvent.click(within(attention).getByRole("button", { name: "Mark 1 resolved" }));
    await waitFor(() => expect(calls.resolved).toEqual([["r2"]]));
    fireEvent.click(within(attention).getByRole("button", { name: "Show resolved" }));
    fireEvent.click(within(attention).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.reopened).toEqual(["r3"]));
  });

  it("says how to start when the project has no experiment", () => {
    overview({ experiments: [], rows: [] });
    expect(screen.getByRole("heading", { name: "No experiments yet" })).toBeTruthy();
    expect(screen.getByText("molab experiment create NAME -p distil")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Needs attention" })).toBeNull();
  });
});

describe("ProjectExperiments", () => {
  it("groups experiments by whether they ran, filters and opens one", () => {
    const opened: string[] = [];
    wrap(
      <ProjectExperiments
        experiments={experiments}
        rows={rows}
        loading={false}
        now={NOW}
        onOpenExperiment={(id) => opened.push(id)}
        onNewExperiment={() => undefined}
      />,
    );
    const table = screen.getByRole("table", { name: "Experiments" });
    expect(table.textContent).toContain("With runs");
    expect(table.textContent).toContain("No runs");
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter experiments" }), {
      target: { value: "Beta" },
    });
    expect(within(table).queryByText("Alpha")).toBeNull();
    fireEvent.click(screen.getByRole("row", { name: "Experiment Beta" }));
    expect(opened).toEqual(["b"]);
  });
});

describe("ProjectKnowledge", () => {
  const doc = (relPath: string, hostPath: string): NoteSummary =>
    ({
      name: relPath,
      title: `Doc ${relPath}`,
      relPath,
      hostPath,
      cls: "Note",
      updatedAt: null,
    }) as NoteSummary;

  it("lists the documents with where they live and opens one", () => {
    const opened: string[] = [];
    wrap(
      <ProjectKnowledge
        hostPath="projects/p"
        docs={[doc("a.md", "projects/p/experiments/a")]}
        loading={false}
        error={null}
        snapshot={{
          projects: [],
          experiments: [{ ...experiments[0], path: "projects/p/experiments/a" }] as never,
          runs: [],
        }}
        createDoc={async () => "x.md"}
        onOpenDoc={(path) => opened.push(path)}
      />,
    );
    const table = screen.getByRole("table");
    expect(table.textContent).toContain("Doc a.md");
    expect(table.textContent).toContain("Alpha");
    fireEvent.click(screen.getByRole("row", { name: "Document Doc a.md" }));
    expect(opened).toEqual(["a.md"]);
    expect(screen.getByRole("button", { name: "New document" })).toBeTruthy();
  });

  it("says why the documents could not be read", () => {
    wrap(
      <ProjectKnowledge
        hostPath="projects/p"
        docs={[]}
        loading={false}
        error="boom"
        snapshot={{ projects: [], experiments: [], runs: [] }}
        createDoc={async () => "x.md"}
        onOpenDoc={() => undefined}
      />,
    );
    expect(screen.getByText("Could not load knowledge documents.")).toBeTruthy();
  });
});
