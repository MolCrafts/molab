import { describe, expect, it } from "@rstest/core";
import { experimentPath, legacyCompareRedirect, projectPath, runPath } from "@/app/entities/paths";
import {
  buildSelectionFromLocation,
  getSelectionPath,
  hierarchyRouteContextFromPath,
} from "@/app/state/useNavigationState";
import type { WorkspaceSnapshot } from "@/app/types";

const snapshot: WorkspaceSnapshot = {
  workspaces: [],
  serveScope: null,
  projects: [
    {
      id: "p 1",
      name: "Project",
      path: "projects/project",
      status: "active",
      summary: "",
      updatedAt: "2026-01-01",
    },
  ],
  experiments: [
    {
      id: "e/1",
      name: "Experiment",
      path: "projects/project/experiments/experiment",
      status: "active",
      summary: "",
      workflowFile: "workflow.json",
      updatedAt: "2026-01-01",
      projectId: "p 1",
      parameterSpace: {},
      workflowSource: null,
    },
  ],
  runs: [],
  assets: [],
  workflows: [
    {
      id: "wf-1",
      name: "Workflow",
      status: "active",
      summary: "",
      updatedAt: "2026-01-01",
      projectId: "p 1",
      experimentId: "e/1",
    },
  ],
  workspaceRoot: null,
  consoleEntries: [],
};

describe("experiment navigation", () => {
  it("round-trips project plugin tabs while retaining their launching explorer", () => {
    for (const explorer of ["knowledge", "files", "projects"] as const) {
      const selection = {
        objectType: "project" as const,
        objectId: "p 1",
        pluginView: "relations",
        pluginFocus: "projects/p 1/knowledges/finding.md",
        pluginExplorer: explorer,
      };
      const path = getSelectionPath(selection, snapshot);
      const url = new URL(path, "http://localhost");
      expect(buildSelectionFromLocation(url.pathname, url.searchParams)).toEqual(selection);
    }
    expect(
      buildSelectionFromLocation("/knowledge", new URLSearchParams("project=p1&plugin=bad/value")),
    ).toEqual({ objectType: "knowledge", objectId: "" });
  });

  it("round-trips a workspace-level document a project serve lists above itself", () => {
    // The server marks a document above the served node by a climbing path; the
    // browser must not resolve its `..` segments away.
    for (const objectId of ["../../knowledges/lesson.md", "knowledges/a b.md"]) {
      const selection = { objectType: "knowledge" as const, objectId };
      const url = new URL(getSelectionPath(selection, snapshot), "http://localhost");
      expect(buildSelectionFromLocation(url.pathname, url.searchParams)).toEqual(selection);
    }
  });

  it("round-trips the git version a knowledge page shows", () => {
    const selection = {
      objectType: "knowledge" as const,
      objectId: "projects/p/knowledges/report.md",
      version: 2,
    };
    const path = getSelectionPath(selection, snapshot);
    expect(path).toBe("/knowledge/projects/p/knowledges/report.md?version=2");
    const url = new URL(path, "http://localhost");
    expect(buildSelectionFromLocation(url.pathname, url.searchParams)).toEqual(selection);
    for (const bad of ["0", "-1", "1.5", "latest"]) {
      expect(
        buildSelectionFromLocation(
          "/knowledge/knowledges/a.md",
          new URLSearchParams({ version: bad }),
        ),
      ).toEqual({ objectType: "knowledge", objectId: "knowledges/a.md" });
    }
  });

  it("builds canonical nested experiment view URLs", () => {
    expect(experimentPath("p 1", "e/1")).toBe("/projects/p%201/experiments/e%2F1");
    expect(experimentPath("p 1", "e/1", "workflow")).toBe(
      "/projects/p%201/experiments/e%2F1/workflow",
    );
    expect(experimentPath("p 1", "e/1", "notebook")).toBe(
      "/projects/p%201/experiments/e%2F1/notebook",
    );
    expect(experimentPath("p 1", "e/1", "parameters")).toBe(
      "/projects/p%201/experiments/e%2F1/parameters",
    );
  });

  it("redirects legacy compare URLs to /compare", () => {
    expect(legacyCompareRedirect("/runs", "tab=compare")).toBe("/compare");
    expect(legacyCompareRedirect("/projects/p/experiments/e/compare", "")).toBe("/compare");
    expect(legacyCompareRedirect("/runs", "")).toBeNull();
  });

  it("parses route-backed experiment tabs", () => {
    expect(
      buildSelectionFromLocation(
        "/projects/p%201/experiments/e%2F1/workflow",
        new URLSearchParams(),
      ),
    ).toEqual({ objectType: "experiment", objectId: "e/1", experimentView: "workflow" });
    expect(
      buildSelectionFromLocation(
        "/projects/p%201/experiments/e%2F1/notebook",
        new URLSearchParams(),
      ),
    ).toEqual({ objectType: "experiment", objectId: "e/1", experimentView: "notebook" });
    expect(
      buildSelectionFromLocation(
        "/projects/p%201/experiments/e%2F1/parameters",
        new URLSearchParams(),
      ),
    ).toEqual({ objectType: "experiment", objectId: "e/1", experimentView: "parameters" });
    expect(
      buildSelectionFromLocation("/experiments/e%2F1/parameters", new URLSearchParams()),
    ).toEqual({ objectType: "experiment", objectId: "e/1", experimentView: "parameters" });
    // The Structures view deep-links too (audit X1: it used to land on the empty editor).
    expect(
      buildSelectionFromLocation(
        "/projects/p%201/experiments/e%2F1/products",
        new URLSearchParams(),
      ),
    ).toEqual({ objectType: "experiment", objectId: "e/1", experimentView: "products" });
  });

  it("routes workflow selections into their owning experiment", () => {
    expect(
      getSelectionPath({ objectType: "workflow", objectId: "wf-1", workflowId: "wf-1" }, snapshot),
    ).toBe("/projects/p%201/experiments/e%2F1/workflow");
  });

  it("extracts encoded parent coordinates before the lazy catalog is loaded", () => {
    expect(hierarchyRouteContextFromPath("/projects/p%201/experiments/e%2F1/runs/run%2F1")).toEqual(
      { projectId: "p 1", experimentId: "e/1" },
    );
    expect(hierarchyRouteContextFromPath("/runs")).toBeNull();
  });

  it("deep-links directly into contextual run plugins", () => {
    expect(runPath("p 1", "e/1", "r/1", "molvis")).toBe(
      "/projects/p%201/experiments/e%2F1/runs/r%2F1?tab=molvis",
    );
    expect(
      buildSelectionFromLocation(
        "/projects/p%201/experiments/e%2F1/runs/r%2F1",
        new URLSearchParams("tab=molq"),
      ),
    ).toEqual({ objectType: "run", objectId: "r/1", objectView: "molq" });
    expect(runPath("p 1", "e/1", "r/1", "parameters")).toBe(
      "/projects/p%201/experiments/e%2F1/runs/r%2F1?tab=parameters",
    );
    expect(
      buildSelectionFromLocation(
        "/projects/p%201/experiments/e%2F1/runs/r%2F1",
        new URLSearchParams("tab=parameters"),
      ),
    ).toEqual({ objectType: "run", objectId: "r/1", objectView: "parameters" });
    expect(
      buildSelectionFromLocation(
        "/projects/p%201/experiments/e%2F1/runs/r%2F1",
        new URLSearchParams("tab=%3Cscript%3E"),
      ),
    ).toEqual({ objectType: "run", objectId: "r/1", objectView: undefined });
  });
});

describe("project navigation", () => {
  it("builds and parses route-backed project tabs", () => {
    expect(projectPath("p 1", "assets")).toBe("/projects/p%201/assets");
    expect(buildSelectionFromLocation("/projects/p%201/assets", new URLSearchParams())).toEqual({
      objectType: "project",
      objectId: "p 1",
      projectView: "assets",
    });
  });

  it("routes the project Knowledge view", () => {
    expect(projectPath("p 1", "knowledge")).toBe("/projects/p%201/knowledge");
    expect(
      buildSelectionFromLocation("/projects/p/knowledge", new URLSearchParams()),
    ).toMatchObject({ objectType: "project", objectId: "p", projectView: "knowledge" });
  });

  it("opens the Overview for the views that left the project (L02)", () => {
    for (const view of ["attention", "timeline", "settings"]) {
      expect(
        buildSelectionFromLocation(`/projects/p/${view}`, new URLSearchParams()),
      ).toMatchObject({ objectType: "project", objectId: "p", projectView: undefined });
    }
  });

  it("keeps the project overview at the short canonical URL", () => {
    expect(getSelectionPath({ objectType: "project", objectId: "p 1" }, snapshot)).toBe(
      "/projects/p%201",
    );
  });
});
