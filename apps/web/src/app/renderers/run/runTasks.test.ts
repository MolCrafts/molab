import { describe, expect, it } from "@rstest/core";
import type { MetricRecordSample } from "@/lib/contribution-types";
import type { TaskGraphJson } from "@/plugins/workflow/task-graph-ir";
import { logTail } from "./logTail";
import { reusedSeconds, taskRows } from "./runTasks";
import { taskProgress } from "./taskProgress";

const sample = (k: string, s: number, task: string, total?: number): MetricRecordSample =>
  ({
    t: "scalar",
    k,
    s,
    v: 1,
    tags: { task, ...(total ? { progress_total: total } : {}) },
  }) as MetricRecordSample;

const task = (id: string, seconds: number | null, extra = {}) => ({
  id,
  type: id,
  status: seconds === null ? "pending" : "completed",
  ...(seconds === null
    ? {}
    : {
        startedAt: "2026-12-24T03:00:00Z",
        finishedAt: new Date(Date.parse("2026-12-24T03:00:00Z") + seconds * 1000).toISOString(),
      }),
  ...extra,
});
const graph = (...task_configs: ReturnType<typeof task>[]): TaskGraphJson => ({
  task_configs,
  links: [],
});

describe("taskProgress", () => {
  it("reads each numbered part of a task and averages them", () => {
    const progress = taskProgress([
      sample("replica_1/pressure", 20, "produce", 100),
      sample("replica_1/pressure", 40, "produce", 100),
      sample("replica_2/pressure", 60, "produce", 100),
      sample("loss", 5, "fit"),
    ]);
    expect([...progress.keys()]).toEqual(["produce"]);
    expect(progress.get("produce")).toMatchObject({
      fraction: 0.5,
      parts: [
        { label: "replica_1", fraction: 0.4 },
        { label: "replica_2", fraction: 0.6 },
      ],
    });
  });

  it("treats a named group as one track", () => {
    expect(taskProgress([sample("eval/loss", 30, "train", 60)]).get("train")).toMatchObject({
      fraction: 0.5,
      parts: [],
    });
  });
});

describe("taskRows", () => {
  it("follows a reused result back to the attempt that computed it", () => {
    const rows = taskRows(
      "e03",
      new Map([
        ["e01", graph(task("melt", 18), task("fit", null))],
        ["e02", graph(task("melt", 0, { reusedFrom: "e01" }), task("fit", 5))],
        [
          "e03",
          graph(task("melt", 0, { reusedFrom: "e02" }), task("fit", 7), task("report", null)),
        ],
      ]),
      new Map(),
      0,
    );
    expect(rows.map(({ id, status, from, seconds }) => [id, status, from, seconds])).toEqual([
      ["melt", "succeeded", "e02", 18],
      ["fit", "succeeded", null, 7],
      ["report", "none", null, null],
    ]);
    expect(reusedSeconds(rows)).toBe(18);
  });

  it("gives no time for a reused result whose attempt is unknown", () => {
    const rows = taskRows(
      "e02",
      new Map([["e02", graph(task("melt", 0, { reusedFrom: "e01" }))]]),
      new Map(),
      0,
    );
    expect(rows[0]?.seconds).toBeNull();
    expect(reusedSeconds(rows)).toBeNull();
  });
});

describe("logTail", () => {
  it("keeps the last lines and splits a leading instant off", () => {
    const lines = logTail("first\n2026-12-24T03:00:00Z  execution started\n\n  indented\n", 2);
    expect(lines.map((line) => line.text)).toEqual(["execution started", "  indented"]);
    expect(lines[0]?.clock).toMatch(/^\d\d:00$/);
    expect(lines[1]?.clock).toBe("");
  });
});
