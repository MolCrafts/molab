import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { scopeRunsOf } from "@/app/renderers/scopeStory";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary } from "@/app/types";
import { ProjectExperiments } from "./ProjectExperiments";
import { ProjectKnowledge } from "./ProjectKnowledge";
import { ProjectOverview } from "./ProjectOverview";

afterEach(cleanup);

const wrap = (node: ReactNode) =>
  renderWorkbench(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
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

const row = (id: string, experimentId: string, status: string): WorkspaceRunRow =>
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
    parameters: {},
    createdAt: "2026-11-02T00:00:00Z",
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
      },
    ],
  }) as unknown as WorkspaceRunRow;

const experiments = [experiment("a", "Alpha"), experiment("b", "Beta")];
const rows = [row("r1", "a", "succeeded"), row("r2", "b", "failed")];

describe("ProjectOverview", () => {
  it("keeps the project gauges and adds the experiments, attention and definition", () => {
    const opened: string[] = [];
    wrap(
      <ProjectOverview
        projectId="p"
        experiments={experiments}
        runs={scopeRunsOf(rows, "experiment")}
        rows={rows}
        partial={false}
        loading={false}
        knowledgeCount={2}
        assetCount={null}
        onOpenRuns={() => undefined}
        onOpenRun={(run) => opened.push(run.id)}
        onPreviewExperiment={() => undefined}
        onOpenExperiment={() => undefined}
        newExperiment={null}
      />,
    );
    const page = screen.getByRole("region", { name: "Project overview" });
    expect(within(page).getByRole("region", { name: "Project gauges" })).toBeTruthy();
    expect(within(page).getByRole("heading", { name: "Outcome by experiment" })).toBeTruthy();
    expect(within(page).getByRole("list", { name: "Headline" }).textContent).toContain("1 of 2");
    const list = within(page).getByRole("region", { name: "Experiments" });
    expect(within(list).getByText("Alpha")).toBeTruthy();
    expect(within(list).getByText("Beta")).toBeTruthy();
    const definition = within(page).getByRole("region", { name: "Definition" });
    expect(definition.textContent).toContain("Knowledge2");
    expect(definition.textContent).toContain("Assets…");
    const attention = within(page).getByRole("region", { name: "Needs attention" });
    fireEvent.click(within(attention).getByRole("button", { name: /Beta/ }));
    expect(opened).toEqual(["r2"]);
  });

  it("says what to do first when nothing has run", () => {
    wrap(
      <ProjectOverview
        projectId="p"
        experiments={[]}
        runs={[]}
        rows={[]}
        partial={false}
        loading={false}
        knowledgeCount={0}
        assetCount={0}
        onOpenRuns={() => undefined}
        onOpenRun={() => undefined}
        onPreviewExperiment={() => undefined}
        onOpenExperiment={() => undefined}
        newExperiment={null}
      />,
    );
    expect(screen.getByRole("list", { name: "First steps" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Needs attention" })).toBeNull();
  });
});

describe("ProjectExperiments", () => {
  it("lists every experiment grouped by status and filters them", () => {
    const opened: string[] = [];
    wrap(
      <ProjectExperiments
        experiments={experiments}
        runs={scopeRunsOf(rows, "experiment")}
        rows={rows}
        loading={false}
        onOpenExperiment={(id) => opened.push(id)}
        onPreviewExperiment={() => undefined}
      />,
    );
    expect(screen.getByText("2 of 2 shown")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter experiments" }), {
      target: { value: "Beta" },
    });
    expect(screen.getByText("1 of 2 shown")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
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
