import { describe, expect, it } from "@rstest/core";

import { facetCounts } from "@/app/components/entity";
import {
  activityOf,
  attentionOf,
  experimentSpansOf,
  exploreFacetsOf,
  exploreItemsOf,
  overviewTilesOf,
  pendingTiles,
  projectDocsOf,
  projectFactsOf,
  rollupStatus,
  wallBarsOf,
} from "@/app/renderers/project/projectModel";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { statusSpec, toneColor } from "@/app/status/vocabulary";

interface Attempt {
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
}

const at = (hour: number, minute = 0): string =>
  `2026-11-02T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`;

const run = (id: string, experimentId: string, attempts: Attempt[]): WorkspaceRunRow => ({
  id,
  name: id,
  workspaceKey: "ws",
  path: `server/path/of/${id}`,
  projectId: "p1",
  projectName: "Project",
  experimentId,
  experimentName: `name of ${experimentId}`,
  definitionHash: `definition-${id}`,
  experimentRevisionId: "revision-1",
  inputs: [],
  targetHint: null,
  statusSummary: {
    total: attempts.length,
    active: 0,
    notStarted: attempts.length === 0,
    byStatus: {},
  },
  parameters: {},
  createdAt: at(0),
  executions: attempts.map((attempt, index) => ({
    executionId: `e0${index + 1}`,
    runId: id,
    mode: index === 0 ? "initial" : "resume",
    status: attempt.status,
    createdAt: attempt.startedAt ?? at(0, index),
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    durationSeconds: null,
    basedOnExecutionId: null,
    schedulerJobId: null,
    backend: null,
    backendMetadata: {},
  })),
});

const ok = (start: number, end: number): Attempt => ({
  status: "succeeded",
  startedAt: at(start),
  finishedAt: at(end),
});

const experiments = [
  { id: "a", name: "Alpha", workflowKind: "code" as const },
  { id: "b", name: "Beta", workflowKind: "document" as const },
  { id: "c", name: "Gamma", workflowKind: null },
];

const rows: WorkspaceRunRow[] = [
  run("a1", "a", [ok(1, 2)]),
  run("a2", "a", [ok(2, 4)]),
  run("b1", "b", [{ status: "cancelled", startedAt: at(3), finishedAt: at(4) }, ok(5, 6)]),
  run("b2", "b", [{ status: "failed", startedAt: at(6), finishedAt: at(7) }]),
  run("b3", "b", [{ status: "running", startedAt: at(8), finishedAt: null }]),
];

describe("rollupStatus", () => {
  it("reads stopped work first, then work in flight, then what settled", () => {
    expect(rollupStatus([])).toBe("pending");
    expect(rollupStatus(["succeeded", "running", "failed"])).toBe("failed");
    expect(rollupStatus(["succeeded", "queued", "running"])).toBe("running");
    expect(rollupStatus(["succeeded", "queued"])).toBe("queued");
    expect(rollupStatus(["succeeded", "cancelled", "pending"])).toBe("succeeded");
    expect(rollupStatus(["cancelled", "pending"])).toBe("cancelled");
  });
});

describe("projectFactsOf", () => {
  const facts = projectFactsOf(experiments, rows);

  it("keeps every experiment, in order, with the facts of its own runs", () => {
    expect(facts.experiments.map((fact) => [fact.name, fact.status, fact.runCount])).toEqual([
      ["Alpha", "succeeded", 2],
      ["Beta", "failed", 3],
      ["Gamma", "pending", 0],
    ]);
    const [alpha, beta, gamma] = facts.experiments;
    // Alpha: 1 h + 2 h; Beta: b1 from its first start to its last finish (3 h), b2 1 h.
    expect(alpha?.wallSeconds).toBe(3 * 3600);
    expect(beta?.wallSeconds).toBe(4 * 3600);
    expect(beta?.finishedRuns).toBe(2);
    expect(beta?.active).toBe(true);
    expect(gamma?.wallSeconds).toBeNull();
    expect(gamma?.lastActivityAt).toBeNull();
  });

  it("takes a live attempt's newest task event or metric record as its last activity", () => {
    const live = run("l1", "c", [{ status: "running", startedAt: at(1), finishedAt: null }]);
    const [first] = live.executions;
    if (first) first.lastActivityAt = at(5, 30);
    const [, , gamma] = projectFactsOf(experiments, [live]).experiments;
    expect(gamma?.lastActivityAt).toBe(Date.parse(at(5, 30)));
  });

  it("rolls the project up from the latest status of each run", () => {
    expect(facts.status).toBe("failed");
    expect(facts.runCount).toBe(5);
    expect(facts.doneCount).toBe(3);
    expect(facts.counts.failed).toBe(1);
    expect(facts.counts.running).toBe(1);
    expect(facts.wallSeconds).toBe(7 * 3600);
    expect(facts.activeExperiments).toBe(1);
    expect(facts.lastActivity).toEqual({ at: Date.parse(at(8)), experimentName: "Beta" });
  });
});

describe("overviewTilesOf", () => {
  it("fills Status, Progress, Wall time and Last activity from the facts", () => {
    const tiles = overviewTilesOf(projectFactsOf(experiments, rows), (iso) => `at ${iso}`);
    expect(tiles.map((tile) => tile.label)).toEqual([
      "Status",
      "Progress",
      "Wall time",
      "Last activity",
    ]);
    const [status, progress, wall, activity] = tiles;
    expect(status).toMatchObject({
      value: "Failed",
      status: "failed",
      caption: "1 of 3 experiments active",
    });
    expect(progress).toMatchObject({
      value: "3 of 5",
      unit: "runs",
      caption: "across 3 experiments",
    });
    expect(wall?.caption).toBe("4 runs finished");
    expect(wall?.value).not.toBe("—");
    expect(activity).toMatchObject({
      value: `at ${new Date(at(8)).toISOString()}`,
      caption: "Beta",
    });
  });

  it("says who needs attention when nothing is active, and stays honest when nothing ran", () => {
    const settled = overviewTilesOf(
      projectFactsOf(
        experiments,
        rows.filter((row) => row.id !== "b3"),
      ),
    );
    expect(settled[0]?.caption).toBe("1 of 3 experiments needs attention");

    const none = overviewTilesOf(
      projectFactsOf([experiments[0] ?? { id: "a", name: "Alpha" }], []),
    );
    expect(none.map((tile) => tile.value)).toEqual(["Pending", "0 of 0", "—", "—"]);
    expect(none[0]?.caption).toBe("1 experiment");
    expect(none[3]?.caption).toBe("nothing has run");
  });

  it("shows no number while the inventory is pending", () => {
    expect(pendingTiles().map((tile) => tile.value)).toEqual(["…", "…", "…", "…"]);
  });
});

describe("experimentSpansOf", () => {
  it("draws one row per experiment that has runs, open-ended while one is going", () => {
    const spans = experimentSpansOf(projectFactsOf(experiments, rows));
    expect(spans).toEqual([
      {
        id: "a",
        label: "Alpha",
        detail: "2 runs",
        start: Date.parse(at(1)),
        end: Date.parse(at(4)),
        status: "succeeded",
      },
      {
        id: "b",
        label: "Beta",
        detail: "3 runs",
        start: Date.parse(at(3)),
        end: null,
        status: "failed",
      },
    ]);
  });
});

describe("attentionOf", () => {
  it("lists runs that need a person first, then runs with an earlier stopped attempt", () => {
    const items = attentionOf(rows, new Map([["b2", "Traceback\n\n  Lost atoms\nmore"]]));
    expect(items).toEqual([
      {
        key: "ws:b2",
        runId: "b2",
        experimentId: "b",
        title: "name of b · b2",
        reason: "Traceback",
        status: "failed",
      },
      {
        key: "ws:b1",
        runId: "b1",
        experimentId: "b",
        title: "name of b · b1",
        reason: "e01 cancelled, e02 succeeded",
        status: "cancelled",
      },
    ]);
  });

  it("falls back to the attempts when the snapshot has no error for the run", () => {
    expect(attentionOf(rows)[0]?.reason).toBe("e01 failed");
  });
});

describe("explore mapping", () => {
  const facts = projectFactsOf(experiments, rows);
  const items = exploreItemsOf(facts);

  it("makes one item per experiment, grouped by its status word", () => {
    expect(items.map((item) => [item.label, item.group, item.runCount])).toEqual([
      ["Alpha", "Succeeded", 2],
      ["Beta", "Failed", 3],
      ["Gamma", "Pending", 0],
    ]);
    expect(items[2]?.facets).toEqual({ status: "pending" });
  });

  it("offers status with human labels, and workflow kind only when declared", () => {
    const facets = exploreFacetsOf(items);
    expect(facets.map((facet) => facet.label)).toEqual(["Status", "Workflow"]);
    expect(facets[0]?.values.map((value) => value.label)).toEqual([
      "Succeeded",
      "Failed",
      "Pending",
    ]);
    expect(facets[0]?.values.map((value) => value.swatch)).toEqual(
      ["succeeded", "failed", "pending"].map((status) => toneColor(statusSpec(status).tone)),
    );
    expect(facets[1]?.values.map((value) => value.value)).toEqual(["code", "document"]);
    expect(facetCounts(items, "workflow")).toEqual({ code: 1, document: 1 });
    expect(
      exploreFacetsOf(exploreItemsOf(projectFactsOf([{ id: "c", name: "Gamma" }], []))),
    ).toHaveLength(1);
  });

  it("bars wall time only for experiments with a finished run", () => {
    const bars = wallBarsOf(facts.experiments);
    expect(bars.map((bar) => [bar.key, bar.value])).toEqual([
      ["a", 3 * 3600],
      ["b", 4 * 3600],
    ]);
  });
});

describe("activityOf", () => {
  it("covers the span the runs themselves cover and counts every attempt", () => {
    const activity = activityOf(rows, 7);
    expect(activity?.window).toEqual({ from: Date.parse(at(1)), to: Date.parse(at(8)) });
    const starts = activity?.buckets.reduce((sum, bucket) => sum + bucket.starts, 0);
    const finishes = activity?.buckets.reduce(
      (sum, bucket) =>
        sum +
        bucket.finishes.succeeded +
        bucket.finishes.failed +
        bucket.finishes.cancelled +
        bucket.finishes.other,
      0,
    );
    expect(starts).toBe(6);
    expect(finishes).toBe(5);
  });

  it("is null when no attempt has started", () => {
    expect(activityOf([run("x", "a", [])])).toBeNull();
  });
});

describe("projectDocsOf", () => {
  it("keeps the documents hosted on the project's own entities", () => {
    const notes = [
      { relPath: "1", hostPath: "p" },
      { relPath: "2", hostPath: "p/e" },
      { relPath: "3", hostPath: "other" },
      { relPath: "4" },
    ];
    expect(projectDocsOf(notes, ["p", "p/e", ""]).map((note) => note.relPath)).toEqual(["1", "2"]);
  });
});
