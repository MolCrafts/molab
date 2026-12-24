import { describe, expect, it } from "@rstest/core";
import type { WorkspaceExecutionRow, WorkspaceRunRow } from "@/app/runs/types";
import type { ProjectSummary } from "@/app/types";
import { projectRows, targetRows } from "./workspaceOverviewModel";

const NOW = Date.parse("2026-12-01T12:00:00Z");

const attempt = (
  status: string,
  target: string,
  startedAt: string,
  finishedAt: string | null,
): WorkspaceExecutionRow => ({
  executionId: `e-${startedAt}`,
  runId: "r",
  mode: "initial",
  status,
  createdAt: startedAt,
  startedAt,
  finishedAt,
  durationSeconds: 0,
  basedOnExecutionId: null,
  schedulerJobId: null,
  backend: null,
  backendMetadata: { target },
});

const run = (
  id: string,
  workspaceKey: string,
  experimentId: string,
  executions: WorkspaceExecutionRow[],
): WorkspaceRunRow => ({
  id,
  name: id,
  workspaceKey,
  path: id,
  projectId: "p",
  projectName: "P",
  experimentId,
  experimentName: experimentId,
  definitionHash: "h",
  experimentRevisionId: "rev",
  inputs: [],
  targetHint: null,
  statusSummary: { total: executions.length, active: 0, notStarted: false, byStatus: {} },
  parameters: {},
  createdAt: "2026-12-01T00:00:00Z",
  executions,
});

const project = (workspaceKey: string): ProjectSummary => ({
  id: "p",
  name: `P of ${workspaceKey}`,
  path: "projects/p",
  status: "active",
  summary: "",
  updatedAt: "",
  workspaceKey,
});

const runs = [
  run("a", "one", "x", [
    attempt("failed", "laptop", "2026-12-01T08:00:00Z", "2026-12-01T08:10:00Z"),
    attempt("succeeded", "cluster", "2026-12-01T09:00:00Z", "2026-12-01T10:00:00Z"),
  ]),
  run("b", "one", "y", [attempt("running", "cluster", "2026-12-01T11:30:00Z", null)]),
  run("c", "two", "x", []),
];

describe("the workspace by project", () => {
  it("keeps projects of one id in two workspaces apart", () => {
    const [one, two] = projectRows([project("one"), project("two")], runs, NOW);
    expect(one).toMatchObject({ experiments: 2, runs: 2, ended: 1, running: true });
    expect(one?.computeSeconds).toBe(600 + 3600 + 1800);
    expect(two).toMatchObject({ runs: 1, ended: 0, running: false, computeSeconds: null });
  });
});

describe("the workspace by target", () => {
  it("counts a run where it ran and only the time it took there", () => {
    expect(targetRows(runs, NOW)).toEqual([
      {
        target: "cluster",
        counts: [
          { status: "succeeded", count: 1 },
          { status: "running", count: 1 },
        ],
        computeSeconds: 5400,
      },
      { target: "laptop", counts: [{ status: "succeeded", count: 1 }], computeSeconds: 600 },
    ]);
  });
});
