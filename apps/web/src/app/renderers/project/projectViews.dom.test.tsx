import { afterEach, describe, expect, it, rs } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { runsApi } from "@/api";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary } from "@/app/types";
import { ProjectExperiments } from "./ProjectExperiments";
import { ProjectKnowledge } from "./ProjectKnowledge";
import { ProjectOverview, type ProjectOverviewProps } from "./ProjectOverview";

afterEach(() => {
  cleanup();
  rs.restoreAllMocks();
});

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

const overview = (overrides: Partial<ProjectOverviewProps> = {}) => {
  const calls: string[] = [];
  wrap(
    <ProjectOverview
      projectName="distil"
      experiments={experiments}
      runs={rows}
      docs={[]}
      loading={false}
      onOpenRuns={(status) => calls.push(`runs:${status}`)}
      onResume={(fact) => calls.push(`resume:${fact.id}`)}
      onOpenExperiment={(id) => calls.push(`experiment:${id}`)}
      onNewExperiment={() => calls.push("new")}
      onChanged={() => calls.push("changed")}
      {...overrides}
    />,
  );
  return calls;
};

describe("ProjectOverview", () => {
  it("says which experiments have open trouble and marks it resolved", async () => {
    const resolve = rs.spyOn(runsApi, "resolveRun").mockResolvedValue({} as never);
    const calls = overview();
    const attention = screen.getByRole("region", { name: "Needs attention" });
    expect(attention.textContent).toContain("Beta");
    fireEvent.click(within(attention).getByRole("button", { name: "Mark resolved" }));
    await waitFor(() => expect(calls).toContain("changed"));
    // r3 failed too, but someone resolved it already.
    expect(resolve.mock.calls).toEqual([["p", "b", "r2"]]);
  });

  it("opens an experiment from its row", () => {
    const calls = overview();
    const table = screen.getByRole("region", { name: "Experiments" });
    fireEvent.click(within(table).getByRole("button", { name: "Alpha" }));
    expect(calls).toEqual(["experiment:a"]);
  });

  it("says how to start when the project has no experiment", () => {
    overview({ experiments: [], runs: [] });
    expect(screen.getByRole("heading", { name: "No experiments yet" })).toBeTruthy();
    expect(screen.getByText("molab experiment create NAME -p distil")).toBeTruthy();
  });
});

describe("ProjectExperiments", () => {
  it("filters by name and by run status, and opens an experiment by its name", () => {
    const opened: string[] = [];
    wrap(
      <ProjectExperiments
        experiments={experiments}
        rows={rows}
        docs={[]}
        loading={false}
        now={NOW}
        onOpenExperiment={(id) => opened.push(id)}
        onNewRun={() => undefined}
        onOpenRun={() => undefined}
        onResumeRun={() => undefined}
        onOpenDoc={() => undefined}
      />,
    );
    const listed = (): (string | null)[] =>
      screen.getAllByRole("row", { name: /^Experiment \w+$/ }).map((row) => row.ariaLabel);
    fireEvent.click(screen.getByRole("button", { name: "Failed, 1" }));
    expect(listed()).toEqual(["Experiment Beta"]);
    fireEvent.click(screen.getByRole("button", { name: "Failed, 1" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter experiments" }), {
      target: { value: "alp" },
    });
    expect(listed()).toEqual(["Experiment Alpha"]);
    fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
    expect(opened).toEqual(["a"]);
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
