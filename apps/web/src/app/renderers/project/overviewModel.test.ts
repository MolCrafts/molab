import { describe, expect, it } from "@rstest/core";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import type { WorkspaceRunRow } from "@/app/runs/types";
import {
  attentionItemsOf,
  inFlightOf,
  inFlightProgress,
  readoutsOf,
  timelineOf,
} from "./overviewModel";

const run = (
  id: string,
  experimentId: string,
  status: string,
  execution: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): WorkspaceRunRow =>
  ({
    id,
    name: id,
    projectId: "p",
    experimentId,
    experimentName: experimentId,
    parameters: { kind: "train-monitor", system: "peo_dp25_n25", max_step: 100_000, job: 6843335 },
    createdAt: "2026-12-16T08:00:00Z",
    attention: status === "failed" || status === "interrupted" ? "open" : null,
    executions: [
      {
        executionId: "e01",
        runId: id,
        status,
        createdAt: "2026-12-16T08:00:00Z",
        startedAt: "2026-12-16T08:00:00Z",
        finishedAt: "2026-12-16T09:00:00Z",
        ...execution,
      },
    ],
    ...extra,
  }) as unknown as WorkspaceRunRow;

/** The cause line Needs attention shows for one row. */
const causeOf = (row: WorkspaceRunRow, series?: RunSeries): string =>
  attentionItemsOf([row], () => series).open[0]?.cause ?? "";

describe("cause line (attentionCause, shared with the experiment)", () => {
  it("gives both instants when the last heartbeat is long before molab noticed", () => {
    const row = run("a", "x", "failed", {
      displayStatus: "interrupted",
      startedAt: "2026-12-16T09:00:00Z",
      finishedAt: "2026-12-17T03:00:00Z",
      errorMessage:
        "Execution e01 was left in 'running' state on host n239 (pid=1) and its directory's heartbeat is 7200s old (threshold 600s).",
    });
    const cause = causeOf(row);
    expect(cause).toContain("Lost contact 16 h after start on n239.");
    expect(cause).toContain("molab marked it interrupted at");
  });

  it("names the step the run reached once its metrics are read", () => {
    const row = run("a", "x", "failed", {
      displayStatus: "interrupted",
      errorMessage: "left in 'running' state on host n239 (pid=2), heartbeat is 7200s old",
    });
    const series: RunSeries = {
      id: "a",
      label: "a",
      color: "",
      series: [
        { key: "train/F_RMSE", points: [{ step: 75_001, wall: 0, y: 400 }], latest: 400 },
        { key: "eval/F_RMSE", points: [{ step: 70_000, wall: 0, y: 380 }], latest: 380 },
      ],
    } as unknown as RunSeries;
    expect(causeOf(row, series)).toMatch(
      /^Lost contact after step 75\u2009001 on n239\. Last heartbeat .*\. Last evaluation: step 70\u2009000\.$/,
    );
  });

  it("says how long a lost run ran when molab noticed promptly", () => {
    const row = run("a", "x", "failed", {
      displayStatus: "interrupted",
      errorMessage: "left in 'running' state on host n230 (pid=2), heartbeat is 300s old",
    });
    expect(causeOf(row)).toBe("Lost contact 1 h after start on n230.");
  });

  it("names an MD job that exited without an exit status", () => {
    const row = run(
      "a",
      "x",
      "failed",
      {
        finishedAt: "2026-12-16T08:00:14Z",
        errorMessage: "job exited without recording an exit status",
      },
      { parameters: { kind: "teacher-md", system: "peo_dp25_n25" } },
    );
    expect(causeOf(row)).toBe(
      "The MD job exited 14 s after start without recording an exit status. The log may say why.",
    );
  });
});

describe("attentionItemsOf", () => {
  it("keeps a superseded failure open and a resolved one apart", () => {
    const { open, resolved } = attentionItemsOf([
      run(
        "a",
        "x",
        "failed",
        {},
        { supersededBy: { runId: "b", jobLabel: "6853500", status: "stopped" } },
      ),
      run("c", "x", "interrupted", {}, { attention: "resolved" }),
      run("d", "x", "succeeded"),
    ]);
    expect(open.map((item) => item.run.id)).toEqual(["a"]);
    expect(open[0]?.rerun?.jobId).toBe("6853500");
    expect(open[0]?.label).toBe("train-monitor · peo_dp25_n25 · 100k");
    expect(resolved.map((item) => item.run.id)).toEqual(["c"]);
  });
});

describe("inFlightOf", () => {
  it("puts the oldest heartbeat first and queued runs after the running ones", () => {
    const items = inFlightOf([
      run("waiting", "x", "queued", { startedAt: null, finishedAt: null }),
      run("new", "x", "running", { lastActivityAt: "2026-12-18T09:00:00Z", finishedAt: null }),
      run("old", "x", "running", { lastActivityAt: "2026-12-18T07:00:00Z", finishedAt: null }),
      run("done", "x", "succeeded"),
    ]);
    expect(items.map((item) => item.run.id)).toEqual(["old", "new", "waiting"]);
    expect(items[2]?.lastHeard).toBeNull();
  });

  it("reads Step and steps/s off the latest metric records, blank until there are any", () => {
    expect(inFlightProgress({ lastStep: 75_001, speed: 2.4417 })).toEqual({
      step: "75\u2009001",
      speed: "2.44",
    });
    expect(inFlightProgress({ lastStep: 1_580_001, speed: 17.02 }).step).toBe(
      "1\u2009580\u2009001",
    );
    expect(inFlightProgress(null)).toEqual({ step: "", speed: "" });
    expect(inFlightProgress({ lastStep: 420_001, speed: null })).toEqual({
      step: "420\u2009001",
      speed: "",
    });
  });
});

describe("timelineOf and readoutsOf", () => {
  const experiments = [
    { id: "y", name: "beta" },
    { id: "x", name: "alpha" },
    { id: "z", name: "empty" },
  ];
  const rows = [
    run("late", "x", "succeeded", {
      startedAt: "2026-12-16T10:00:00Z",
      finishedAt: "2026-12-16T11:00:00Z",
    }),
    run("early", "x", "failed", {
      startedAt: "2026-12-16T06:00:00Z",
      finishedAt: "2026-12-16T07:00:00Z",
    }),
    run("live", "y", "running", { startedAt: "2026-12-17T06:00:00Z", finishedAt: null }),
  ];
  const now = Date.parse("2026-12-18T00:00:00Z");

  it("groups lanes by experiment name, orders them by start and lists empty experiments apart", () => {
    const timeline = timelineOf(experiments, rows, now);
    expect(timeline.groups.map((group) => group.experiment.name)).toEqual(["alpha", "beta"]);
    expect(timeline.groups[0]?.lanes.map((lane) => lane.run.id)).toEqual(["early", "late"]);
    expect(timeline.empty.map((experiment) => experiment.name)).toEqual(["empty"]);
    // A live attempt's bar ends now.
    expect(timeline.groups[1]?.lanes[0]?.spans[0]?.[1]).toBe(now);
    expect(timeline.present).toEqual(["running", "failed", "succeeded"]);
  });

  it("counts what is live and how many experiments have no run", () => {
    const readouts = readoutsOf(experiments, rows, now);
    expect(readouts.running).toBe(1);
    expect(readouts.runCount).toBe(3);
    expect(readouts.experimentsWithoutRuns).toBe(1);
  });
});
