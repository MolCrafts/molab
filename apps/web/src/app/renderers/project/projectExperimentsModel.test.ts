import { describe, expect, it } from "@rstest/core";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary } from "@/app/types";
import { experimentRows, variesText } from "./projectExperimentsModel";

const NOW = Date.parse("2026-03-01T13:00:00Z");
const experiment = (id: string): ExperimentSummary =>
  ({ id, name: id, path: `projects/p/experiments/${id}` }) as ExperimentSummary;
const row = (id: string, parameters: Record<string, unknown>, status: string): WorkspaceRunRow =>
  ({
    id,
    name: id,
    projectId: "p",
    experimentId: "size",
    parameters,
    executions: [
      {
        executionId: "e01",
        status,
        createdAt: "2026-03-01T12:00:00Z",
        startedAt: "2026-03-01T12:00:00Z",
        finishedAt: status === "running" ? null : "2026-03-01T12:10:00Z",
      },
    ],
  }) as unknown as WorkspaceRunRow;
const doc = (hostPath: string, cls: string, status: string | null): NoteSummary =>
  ({ name: hostPath, relPath: hostPath, hostPath, cls, status, excerpt: "" }) as NoteSummary;

describe("experimentRows", () => {
  const rows = experimentRows(
    [experiment("size"), experiment("size-2")],
    [
      row("a", { n: 256, steps: 100, job: "1" }, "succeeded"),
      row("b", { n: 500, steps: 100, job: "2" }, "running"),
    ],
    [
      doc("projects/p/experiments/size", "Milestone", "met"),
      doc("projects/p/experiments/size/runs/a", "Finding", null),
      doc("projects/p/experiments/size-2", "Milestone", "open"),
    ],
    NOW,
  );

  it("tells what varies from what is fixed, and leaves job ids out", () => {
    expect(rows[0]?.varies.map((entry) => entry.key)).toEqual(["n"]);
    expect(rows[0]?.fixed.map((entry) => entry.key)).toEqual(["steps"]);
    expect(variesText(rows[0]?.varies ?? [])).toBe("n");
  });

  it("counts ended runs and sums time, a running attempt up to now", () => {
    expect(rows[0]).toMatchObject({ ended: 1, running: true, computeSeconds: 600 + 3600 });
  });

  it("gives each experiment only its own documents", () => {
    expect(rows.map((entry) => [entry.docs.length, entry.milestone])).toEqual([
      [2, "met"],
      [1, "open"],
    ]);
  });
});
