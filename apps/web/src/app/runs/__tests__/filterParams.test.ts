/**
 * Round-trip tests for filterParams: URL → WorkspaceRunsFilters → URL.
 */

import { describe, expect, it } from "@rstest/core";

import {
  absorbFacetTokens,
  hasActiveFilters,
  parseFilterParams,
  setFinished,
  toggleArrayFilter,
  writeFilterParams,
} from "@/app/runs/filterParams";

describe("parseFilterParams", () => {
  it("decodes comma-separated multi-value params", () => {
    const params = new URLSearchParams("status=running,failed&backend=slurm");
    expect(parseFilterParams(params)).toEqual({
      status: ["running", "failed"],
      backend: ["slurm"],
    });
  });

  it("keeps a known Finished window and the free tokens", () => {
    expect(parseFilterParams(new URLSearchParams("finished=24h&q=driver:ase"))).toEqual({
      finished: "24h",
      q: "driver:ase",
    });
    expect(parseFilterParams(new URLSearchParams("finished=bogus"))).toEqual({});
  });
});

describe("writeFilterParams", () => {
  it("clears keys when their array is empty", () => {
    const prev = new URLSearchParams("status=running&backend=slurm");
    const next = writeFilterParams(prev, { backend: ["slurm"] });
    expect(next.get("status")).toBeNull();
    expect(next.get("backend")).toBe("slurm");
  });

  it("preserves unrelated params", () => {
    const prev = new URLSearchParams("runId=abc");
    const next = writeFilterParams(prev, { status: ["running"] });
    expect(next.get("runId")).toBe("abc");
    expect(next.get("status")).toBe("running");
  });
});

describe("toggleArrayFilter", () => {
  it("adds a value not present and removes one already present", () => {
    expect(toggleArrayFilter({}, "status", "running").status).toEqual(["running"]);
    expect(
      toggleArrayFilter({ status: ["running", "failed"] }, "status", "running").status,
    ).toEqual(["failed"]);
  });

  it("clears experimentId when projectId changes", () => {
    const next = toggleArrayFilter({ projectId: ["A"], experimentId: ["e1"] }, "projectId", "B");
    expect(next.projectId).toEqual(["A", "B"]);
    expect(next.experimentId).toBeUndefined();
  });
});

describe("setFinished", () => {
  it("picks one window; Any time clears it", () => {
    expect(setFinished({}, "24h").finished).toBe("24h");
    expect(setFinished({ finished: "24h" }, "7d").finished).toBe("7d");
    expect(setFinished({ finished: "24h" }, null)).toEqual({});
  });
});

describe("absorbFacetTokens", () => {
  it("turns facet tokens into picks and keeps the rest as free tokens", () => {
    const next = absorbFacetTokens(
      {},
      "status:failed,interrupted project:NVE target:laptop finished:7d nve",
      [{ id: "nve-drift", name: "NVE" }],
    );
    expect(next).toEqual({
      status: ["failed", "interrupted"],
      projectId: ["nve-drift"],
      target: ["laptop"],
      finished: "7d",
      q: "nve",
    });
  });
});

describe("hasActiveFilters", () => {
  it("is true once any filter is set", () => {
    expect(hasActiveFilters({})).toBe(false);
    expect(hasActiveFilters({ status: ["running"] })).toBe(true);
    expect(hasActiveFilters({ finished: "7d" })).toBe(true);
    expect(hasActiveFilters({ q: "nve" })).toBe(true);
  });
});
