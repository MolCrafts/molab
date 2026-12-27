import { beforeEach, describe, expect, it } from "@rstest/core";
import type { WorkspaceSnapshot } from "@/app/types";
import { createPluginAPI } from "@/plugins/api/create_api";
import { resetContributionRuntimeForTests } from "@/plugins/contribution-runtime";
import { registerCoreNavigation } from "@/plugins/core/navigation";
import { buildTrail } from "./breadcrumbTrail";

const snapshot = {
  serveScope: null,
  projects: [{ id: "p1", name: "NVE Drift" }],
  experiments: [{ id: "e1", name: "Integrator Benchmark", projectId: "p1" }],
  runs: [
    {
      id: "r1",
      name: "ase · nve · 2 fs",
      projectId: "p1",
      experimentId: "e1",
      executionHistory: [
        { executionId: "e01", mode: "initial" },
        { executionId: "e02", mode: "resume" },
      ],
    },
  ],
  workflows: [],
  assets: [{ id: "a1", name: "trajectory.xyz" }],
} as unknown as WorkspaceSnapshot;

describe("buildTrail", () => {
  beforeEach(() => {
    resetContributionRuntimeForTests();
    registerCoreNavigation(createPluginAPI("core").api);
  });

  it("walks from the project to the run, and only the ancestors navigate", () => {
    const trail = buildTrail({ objectType: "run", objectId: "r1" }, "projects", snapshot);
    expect(trail.map((item) => [item.kind, item.label])).toEqual([
      ["project", "NVE Drift"],
      ["experiment", "Integrator Benchmark"],
      ["run", "ase · nve · 2 fs"],
    ]);
    expect(trail.map((item) => Boolean(item.to))).toEqual([true, true, false]);
  });

  it("puts a task under its run", () => {
    const trail = buildTrail(
      { objectType: "task", objectId: "md", taskId: "md", runId: "r1" },
      "projects",
      snapshot,
    );
    expect(trail.map((item) => item.kind)).toEqual(["project", "experiment", "run", "task"]);
  });

  it("starts a non-hierarchy entity at its section", () => {
    const trail = buildTrail({ objectType: "asset", objectId: "a1" }, "asset", snapshot);
    expect(trail.map((item) => item.kind)).toEqual(["section", "asset"]);
    expect(trail[1]?.label).toBe("trajectory.xyz");
  });

  it("names a project with that project alone", () => {
    const trail = buildTrail({ objectType: "project", objectId: "p1" }, "projects", snapshot);
    expect(trail.map((item) => [item.kind, item.label])).toEqual([["project", "NVE Drift"]]);
  });

  it("names a section page with that section alone", () => {
    expect(buildTrail(null, "dashboard", snapshot)).toEqual([
      { kind: "section", label: "Dashboard" },
    ]);
    expect(buildTrail(null, "missing", snapshot)).toEqual([]);
  });

  it("starts a workspace page at Workspace and a project page at the project", () => {
    expect(buildTrail(null, "runs", snapshot).map((item) => item.label)).toEqual([
      "Workspace",
      "Runs",
    ]);
    expect(buildTrail(null, "settings", snapshot).map((item) => item.label)).toEqual([
      "Workspace",
      "Settings",
    ]);
    expect(buildTrail({ objectType: "asset", objectId: "a1" }, "assets", snapshot)[0]?.label).toBe(
      "Workspace",
    );
    expect(
      buildTrail({ objectType: "project", objectId: "p1" }, "runs", snapshot).map(
        (item) => item.label,
      ),
    ).toEqual(["NVE Drift"]);
  });
});
