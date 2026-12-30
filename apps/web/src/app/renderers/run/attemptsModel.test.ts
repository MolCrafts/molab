import { describe, expect, it } from "@rstest/core";
import type { ExecutionRecordSummary } from "@/app/types";
import type { TaskNodeJson } from "@/plugins/workflow/task-graph-ir";
import { attemptNotice, attemptTasks } from "./attemptsModel";

const task = (id: string, rest: Partial<TaskNodeJson> = {}): TaskNodeJson => ({
  id,
  type: "t",
  ...rest,
});
const attempt = (rest: Partial<ExecutionRecordSummary>): ExecutionRecordSummary => ({
  executionId: "e01",
  mode: "initial",
  createdAt: "2026-12-22T19:32:05",
  startedAt: "2026-12-22T19:32:05",
  finishedAt: "2026-12-22T19:39:01",
  status: "failed",
  basedOnExecutionId: null,
  executor: {},
  environment: {},
  error: null,
  ...rest,
});

describe("an attempt's tasks", () => {
  it("count what was reused and what it ran, and name the one left open", () => {
    const started = { startedAt: "2026-12-22T19:32:05" };
    const graph = {
      links: [],
      task_configs: [
        task("melt", { status: "completed", reusedFrom: "e01" }),
        task("check", { status: "completed", ...started, finishedAt: "2026-12-22T19:33:00" }),
        task("produce", { status: "running", ...started }),
        task("collect", { status: "pending" }),
      ],
    };
    expect(attemptTasks(graph)).toEqual({ reused: 1, ran: 2, open: "produce" });
    expect(attemptTasks(undefined)).toBeNull();
  });
});

describe("the notice of an attempt that broke", () => {
  const interrupted = attempt({
    error: { type: "ZombieRun", heartbeat_at: "2026-12-22T19:33:35" },
  });

  it("says when an interrupted attempt was last alive and what continued it", () => {
    const next = attempt({ executionId: "e02", mode: "resume", basedOnExecutionId: "e01" });
    expect(attemptNotice(interrupted, [interrupted, next], "produce")).toBe(
      "The process stopped without finishing. Its last sign of life was at 19:33, during produce. e02 continued from here.",
    );
    expect(attemptNotice(interrupted, [interrupted], null)).toBe(
      "The process stopped without finishing. Its last sign of life was at 19:33. Resume continues from what it finished.",
    );
  });

  it("gives a failure's own reason", () => {
    const failed = attempt({ error: { type: "ValueError", message: "bad box\ntrace" } });
    expect(attemptNotice(failed, [failed], "melt")).toBe(
      "melt failed: ValueError: bad box. Resume continues from what it finished.",
    );
  });

  it("is absent for an attempt that did not break", () => {
    expect(attemptNotice(attempt({ status: "succeeded" }), [], null)).toBeNull();
    expect(attemptNotice(attempt({ status: "cancelled" }), [], null)).toBeNull();
  });
});
