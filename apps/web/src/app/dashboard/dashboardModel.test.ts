import { describe, expect, it } from "@rstest/core";
import {
  hasMeasurableExecutions,
  isInventoryBlocked,
  showDashboardSkeleton,
  showWorkspaceTab,
  workspaceProblems,
} from "@/app/dashboard/dashboardModel";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { WorkspaceSnapshot } from "@/app/types";

const snapshot: WorkspaceSnapshot = {
  workspaces: [],
  serveScope: null,
  projects: [],
  experiments: [],
  runs: [],
  assets: [],
  workflows: [],
  workspaceRoot: null,
  consoleEntries: [],
};

const run = (id: string, status: string, createdAt: string): WorkspaceRunRow => ({
  id,
  name: id,
  workspaceKey: "ws",
  path: `projects/project/experiments/experiment/runs/${id}`,
  projectId: "project",
  projectName: "Project",
  experimentId: "experiment",
  experimentName: "Experiment",
  definitionHash: `definition-${id}`,
  experimentRevisionId: "revision-1",
  inputs: [],
  targetHint: null,
  statusSummary: {
    total: 1,
    active: status === "running" || status === "queued" ? 1 : 0,
    notStarted: false,
    byStatus: { [status]: 1 },
  },
  parameters: {},
  createdAt,
  executions: [
    {
      executionId: `execution-${id}`,
      runId: id,
      mode: "initial",
      status,
      createdAt,
      startedAt: createdAt,
      finishedAt: status === "failed" || status === "succeeded" ? createdAt : null,
      durationSeconds: 0,
      basedOnExecutionId: null,
      schedulerJobId: null,
      backend: null,
      backendMetadata: {},
    },
  ],
});

const workspace = (key: string, over: Partial<WorkspaceSnapshot["workspaces"][number]> = {}) => ({
  key,
  label: `${key} lab`,
  isRemote: true,
  path: null,
  active: false,
  unreachable: false,
  ...over,
});

describe("workspaceProblems", () => {
  it("puts a failed poll before dead workspaces and names each workspace once", () => {
    const { shown, hidden } = workspaceProblems(
      {
        ...snapshot,
        workspaces: [
          workspace("remote", { needsAuth: true }),
          workspace("down", { unreachable: true }),
        ],
      },
      { runsError: "Failed to fetch", unreachableKeys: ["remote", "down", "bench"] },
    );
    expect(shown.map((item) => item.title)).toEqual([
      "Runs are unavailable.",
      "down lab is unreachable.",
      "bench did not return runs.",
    ]);
    expect(shown[0]?.detail).toBe("Failed to fetch");
    expect(hidden).toBe(0);
  });

  it("counts the problems past the ones shown", () => {
    const keys = Array.from({ length: 7 }, (_, index) => `remote-${index}`);
    const { shown, hidden } = workspaceProblems({
      ...snapshot,
      workspaces: keys.map((key) => workspace(key, { unreachable: true })),
    });
    expect([shown.length, hidden]).toEqual([5, 2]);
  });

  it("warns of runs left out, unless none could be read", () => {
    const ids = (options: Parameters<typeof workspaceProblems>[1]) =>
      workspaceProblems(snapshot, options).shown.map((item) => item.id);
    expect(ids({ truncated: true })).toEqual(["runs-truncated"]);
    expect(ids({ truncated: true, runsError: "Failed" })).toEqual(["runs-unavailable"]);
  });
});

describe("the run inventory", () => {
  it("is not blocked by being truncated", () => {
    expect(isInventoryBlocked(snapshot, { truncated: true })).toBe(false);
    expect(isInventoryBlocked(snapshot, { runsError: "Failed to fetch" })).toBe(true);
    const unsynced = { loading: false, rowCount: 0, synced: false };
    expect(showDashboardSkeleton({ ...unsynced, blocked: false })).toBe(true);
    expect(showDashboardSkeleton({ ...unsynced, blocked: true })).toBe(false);
  });

  it("hides the workspace tab when a synced inventory has no executions", () => {
    const idle = {
      ...run("ddbf4f35", "pending", "2026-10-12T16:36:58Z"),
      statusSummary: { total: 0, active: 0, notStarted: true, byStatus: {} },
      executions: [],
    };

    expect(hasMeasurableExecutions([idle])).toBe(false);
    expect(hasMeasurableExecutions([run("done", "succeeded", "2026-10-12T16:36:58Z")])).toBe(true);
    expect(showWorkspaceTab({ synced: false, blocked: false, measurable: false })).toBe(true);
    expect(showWorkspaceTab({ synced: true, blocked: true, measurable: false })).toBe(true);
    expect(showWorkspaceTab({ synced: true, blocked: false, measurable: false })).toBe(false);
    expect(showWorkspaceTab({ synced: true, blocked: false, measurable: true })).toBe(true);
  });
});
