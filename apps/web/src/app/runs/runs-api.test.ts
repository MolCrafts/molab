/**
 * Tests for the workspace runs API client. Filtering moved entirely to the
 * client layer (see aggregates.ts), so the API now only knows about a
 * pagination window; this suite verifies URL composition and error format.
 */

import { afterEach, describe, expect, it, rs } from "@rstest/core";

import { workspaceRunsApi } from "@/app/runs/api";

afterEach(() => {
  rs.restoreAllMocks();
});

const okJson = (body: object): Response => new Response(JSON.stringify(body), { status: 200 });

const emptyResponse = (): Response =>
  okJson({
    runs: [],
    stats: { total: 0, running: 0, pending: 0, failed: 0, succeeded: 0 },
    total: 0,
    truncated: false,
  });

describe("workspaceRunsApi.listRuns", () => {
  it("calls the bare endpoint, or encodes the pagination window when given", async () => {
    const fetchSpy = rs.spyOn(globalThis, "fetch").mockImplementation(async () => emptyResponse());

    await workspaceRunsApi.listRuns();
    await workspaceRunsApi.listRuns({ offset: 100, limit: 50 });

    expect(fetchSpy.mock.calls.map((call) => call[0])).toEqual([
      "/api/workspace/runs",
      "/api/workspace/runs?offset=100&limit=50",
    ]);
  });

  it("throws a descriptive error on non-OK response", async () => {
    rs.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "boom" }), { status: 500 }),
    );

    await expect(workspaceRunsApi.listRuns()).rejects.toThrow(
      /List workspace runs failed \(500\): boom/,
    );
  });
});
