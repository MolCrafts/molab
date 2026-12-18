import { describe, expect, it } from "@rstest/core";
import type { ExecutionRecordSummary } from "@/app/types";
import { shortHash } from "@/lib/format";
import type { TaskGraphJson } from "@/plugins/workflow/task-graph-ir";
import {
  dependencyOrder,
  journalExtras,
  overviewTiles,
  runAttention,
  runDefinition,
  runTasks,
  structureReadout,
  taskClockRows,
  taskCounts,
  workflowChain,
} from "./runTasks";

const attempt = (
  executionId: string,
  status: string,
  extra: Partial<ExecutionRecordSummary> = {},
): ExecutionRecordSummary => ({
  executionId,
  mode: "initial",
  createdAt: "2026-03-01T12:00:00Z",
  startedAt: "2026-03-01T12:00:00Z",
  finishedAt: "2026-03-01T12:05:00Z",
  status,
  basedOnExecutionId: null,
  executor: {},
  environment: {},
  error: null,
  ...extra,
});

/** A three-task journal: `a` seeded from e01, `b` ran, `c` failed; `b` and `c` both follow `a`. */
const journal = {
  seeded_from: { a: { execution_id: "e01", ref: "sha256:aa" } },
  task_configs: [
    { id: "c", status: "failed", executor: "process", error: "ValueError: nope\n  at step" },
    { id: "a", status: "completed" },
    { id: "b", status: "completed", executor: "thread" },
  ],
};
const graph: TaskGraphJson = {
  task_configs: [
    {
      id: "c",
      type: "t",
      status: "failed",
      startedAt: "2026-03-01T12:02:00Z",
      finishedAt: "2026-03-01T12:04:00Z",
      error: "ValueError: nope\n  at step",
    },
    { id: "a", type: "t", status: "completed" },
    {
      id: "b",
      type: "t",
      label: "Build",
      status: "completed",
      startedAt: "2026-03-01T12:01:00Z",
      finishedAt: "2026-03-01T12:01:30Z",
    },
  ],
  links: [
    { from: "a", to: "b" },
    { from: "a", to: "c" },
  ],
};
const e02 = attempt("e02", "failed", {
  mode: "resume",
  basedOnExecutionId: "e01",
  executor: { target: "hpc" },
  error: { type: "WorkflowError", message: "task c failed" },
});
const NOW = Date.parse("2026-03-01T13:00:00Z");

describe("dependencyOrder", () => {
  it("puts a task after everything it depends on and keeps journal order within a step", () => {
    expect(
      dependencyOrder(
        ["c", "a", "b"],
        [
          { from: "a", to: "b" },
          { from: "a", to: "c" },
        ],
      ).map(({ id, level }) => [id, level]),
    ).toEqual([
      ["a", 0],
      ["c", 1],
      ["b", 1],
    ]);
  });

  it("keeps tasks on a cycle, after the rest", () => {
    const order = dependencyOrder(
      ["x", "y", "root"],
      [
        { from: "x", to: "y" },
        { from: "y", to: "x" },
      ],
    );
    expect(order.map(({ id }) => id)).toEqual(["root", "x", "y"]);
  });
});

describe("runTasks", () => {
  const tasks = runTasks(graph, journal, e02, NOW);

  it("reads the executor and the seed from the journal", () => {
    expect(journalExtras(journal).get("a")).toEqual({ executor: null, seededFrom: "e01" });
    expect(tasks.map((task) => [task.id, task.status, task.executor, task.reusedFrom])).toEqual([
      ["a", "succeeded", null, "e01"],
      ["c", "failed", "process", null],
      ["b", "succeeded", "thread", null],
    ]);
  });

  it("times only the bodies that ran here", () => {
    expect(tasks.map((task) => task.seconds)).toEqual([null, 120, 30]);
    expect(tasks.find((task) => task.id === "b")?.label).toBe("Build");
  });

  it("reads a task that never started as waiting in a queued attempt and not started otherwise", () => {
    const idle: TaskGraphJson = { task_configs: [{ id: "a", type: "t" }], links: [] };
    expect(runTasks(idle, null, attempt("e01", "queued"), NOW)[0]?.status).toBe("queued");
    expect(runTasks(idle, null, attempt("e01", "failed"), NOW)[0]?.status).toBe("none");
  });

  it("counts a reused task as a success in the dial", () => {
    const counts = taskCounts(tasks);
    expect([counts.total, counts.succeeded, counts.failed]).toEqual([3, 2, 1]);
  });

  it("fills the tiles from the attempt and its tasks; the status is the verdict's", () => {
    const tiles = overviewTiles(e02, tasks, NOW);
    expect(tiles.map((tile) => tile.label)).toEqual(["Progress", "Wall time", "Last activity"]);
    expect(tiles[0]).toMatchObject({
      value: "2 of 3",
      unit: "tasks",
      caption: "1 reused from cache · 1 failed",
    });
    expect(tiles[1]).toMatchObject({ value: "5 m", caption: "hpc" });
    expect(tiles[2]?.caption).toBe("c failed");
    expect(tiles[2]?.instant).toBeTruthy();
  });

  it("has no tiles for a run with no attempt", () => {
    expect(overviewTiles(null, [], NOW)).toEqual([]);
  });

  it("drops Progress for a task-less attempt and takes its last activity from the metrics", () => {
    const live = attempt("e01", "running", { finishedAt: null });
    const tiles = overviewTiles(live, [], NOW, {
      at: "2026-03-01T12:04:00Z",
      caption: "step 190 001",
    });
    expect(tiles.map((tile) => tile.label)).toEqual(["Wall time", "Last activity"]);
    expect(tiles[1]).toMatchObject({ instant: "2026-03-01T12:04:00Z", caption: "step 190 001" });
  });

  it("puts a bar on the clock for what ran and a word for what did not", () => {
    const rows = taskClockRows(tasks, e02);
    expect(rows.map((row) => [row.key, row.note])).toEqual([
      ["a", "reused from e01"],
      ["c", null],
      ["b", null],
    ]);
    expect(rows[1]?.tip).toContain("process");
  });

  it("lists failed tasks, an attempt error no task said, and the other failed attempts", () => {
    const items = runAttention(tasks, e02, [attempt("e01", "cancelled"), e02]);
    expect(items.map((item) => [item.key, item.target.kind])).toEqual([
      ["task:c", "task"],
      ["attempt:e02", "attempts"],
      ["earlier:e01", "attempts"],
    ]);
    expect(items[0]?.reason).toBe("ValueError: nope");
    expect(items[1]?.reason).toBe("WorkflowError: task c failed");
    expect(items[2]?.reason).toMatch(/^Cancelled at \d\d:\d\d$/);
    // The attempt's error is not repeated when it is the task's own.
    const same = attempt("e03", "failed", { error: { message: "ValueError: nope\n  at step" } });
    expect(runAttention(tasks, same, [same]).map((item) => item.key)).toEqual(["task:c"]);
    expect(runAttention([], attempt("e01", "succeeded"), [attempt("e01", "succeeded")])).toEqual(
      [],
    );
  });

  it("splits the parameters into what varies across the experiment and what does not", () => {
    const self = { id: "r1", title: "r1", parameters: { seed: 1, steps: 100 }, status: "failed" };
    const sibling = {
      id: "r2",
      title: "r2",
      parameters: { seed: 2, steps: 100 },
      status: "failed",
    };
    const definition = runDefinition(self, [sibling], tasks, [attempt("e01", "cancelled"), e02]);
    expect(definition.varies).toEqual([{ key: "seed", value: "1" }]);
    expect(definition.constant).toEqual([{ key: "steps", value: "100" }]);
    expect(definition.workflow).toBe("a → c, Build");
    expect(definition.attempts).toEqual(["e01 · initial", "e02 · resume"]);
  });

  it("names the arrangement and shortens a digest", () => {
    expect(structureReadout(tasks)).toBe("3 tasks in 2 steps");
    expect(structureReadout([])).toBeNull();
    expect(workflowChain([])).toBe("");
    expect(shortHash("sha256:0123456789abcdef")).toBe("sha256:0123…cdef");
  });
});
