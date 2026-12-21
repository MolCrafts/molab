import { describe, expect, it } from "@rstest/core";
import { dark, light } from "@/lib/brand";
import {
  ATTENTION_GROUPS,
  attemptStatus,
  CHART_GROUPS,
  countOpenAttention,
  countStatuses,
  FINISHED_GROUPS,
  isActiveStatus,
  isNotStarted,
  isReused,
  latestStatus,
  needsAttention,
  normalizeStatus,
  RUN_STATUSES,
  rollupStatus,
  STATUS,
  STATUS_INK,
  STATUS_ORDER,
  statusColor,
  statusRank,
  treeRollup,
} from "./vocabulary";

describe("the status vocabulary (Foundations · Status)", () => {
  it("names seven run states and No runs, in the one canonical order", () => {
    expect(STATUS_ORDER.map((key) => STATUS[key].word)).toEqual([
      "Running",
      "Queued",
      "Interrupted",
      "Failed",
      "Stopped",
      "Cancelled",
      "Succeeded",
      "No runs",
    ]);
    expect(CHART_GROUPS.map((group) => group.id)).toEqual([...RUN_STATUSES]);
  });

  it("gives every state its meaning, word for word, as the tooltip", () => {
    expect(Object.fromEntries(STATUS_ORDER.map((key) => [key, STATUS[key].meaning]))).toEqual({
      running: "Working now.",
      queued: "Waiting for the scheduler.",
      interrupted: "molab lost contact (no heartbeat). The code may have been fine.",
      failed: "The job ended with an error or without an exit status.",
      stopped: "Reached its step limit before the stop rule was met: not converged.",
      cancelled: "Stopped on purpose.",
      succeeded: "Finished and met its goal.",
      none: "Nothing has run here yet.",
    });
  });

  it("keeps Problem apart: a neutral outline triangle, never the Interrupted one", () => {
    expect(STATUS.problem.word).toBe("Problem");
    expect(STATUS.problem.glyph).not.toBe(STATUS.interrupted.glyph);
    expect(STATUS.problem.group).toBeNull();
    expect(STATUS_INK.light.problem).not.toBe(STATUS_INK.light.interrupted);
  });

  it("uses the active Fluent theme for every status glyph", () => {
    for (const [mode, theme] of [
      ["light", light],
      ["dark", dark],
    ] as const) {
      expect(STATUS_INK[mode]).toEqual({
        running: theme.colorBrandForeground1,
        queued: theme.colorNeutralForeground3,
        interrupted: theme.colorStatusWarningForeground1,
        failed: theme.colorStatusDangerForeground1,
        stopped: theme.colorNeutralForeground2,
        cancelled: theme.colorNeutralForeground3,
        succeeded: theme.colorStatusSuccessForeground1,
        none: theme.colorNeutralForeground4,
        problem: theme.colorNeutralForeground3,
      });
    }
    expect(statusColor("stopped")).toBe("var(--colorNeutralForeground2)");
    expect(statusColor("running")).toBe("var(--colorBrandForeground1)");
  });

  it("normalises wire spellings and never invents a state", () => {
    expect(normalizeStatus("completed")).toBe("succeeded");
    expect(normalizeStatus("SUCCESS")).toBe("succeeded");
    expect(normalizeStatus("cached")).toBe("succeeded");
    expect(normalizeStatus("finalizing")).toBe("running");
    expect(normalizeStatus("not_started")).toBe("none");
    expect(normalizeStatus("submitted")).toBe("queued");
    expect(normalizeStatus("stopped")).toBe("stopped");
    expect(normalizeStatus("canceled")).toBe("cancelled");
    expect(normalizeStatus("timed_out")).toBe("failed");
    expect(normalizeStatus("unavailable")).toBe("problem");
    expect(normalizeStatus("something-new")).toBe("problem");
    expect(normalizeStatus(null)).toBe("none");
  });

  it("keeps the folded distinctions as predicates", () => {
    expect(["queued", "running", "finalizing", "pending", "succeeded"].map(isActiveStatus)).toEqual(
      [true, true, true, false, false],
    );
    expect([null, "pending", "not_started", "queued"].map(isNotStarted)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(["cached", "reused", "succeeded"].map(isReused)).toEqual([true, true, false]);
  });
});

describe("attempts and runs", () => {
  it("reads a run by its latest attempt, not by any past success", () => {
    expect(latestStatus([{ status: "succeeded" }, { status: "failed" }])).toBe("failed");
    expect(latestStatus([])).toBe("none");
  });

  it("shows a ZombieRun failure as Interrupted, and prefers the server's displayStatus", () => {
    const zombie = { status: "failed", error: { type: "ZombieRun", message: "owner gone" } };
    expect(attemptStatus(zombie)).toBe("interrupted");
    expect(attemptStatus({ status: "failed", error: { type: "ValueError" } })).toBe("failed");
    expect(attemptStatus({ ...zombie, displayStatus: "failed" })).toBe("failed");
    expect(attemptStatus({ status: "succeeded", displayStatus: "stopped" })).toBe("stopped");
  });
});

describe("counts, rollups and attention", () => {
  it("counts every status in the total and each in its state", () => {
    expect(
      countStatuses(["succeeded", "interrupted", "finalizing", "not_started", "stopped", null]),
    ).toEqual({
      total: 6,
      running: 1,
      queued: 0,
      interrupted: 1,
      failed: 0,
      stopped: 1,
      cancelled: 0,
      succeeded: 1,
    });
  });

  it("counts the open set: failed or interrupted, until marked resolved", () => {
    expect(FINISHED_GROUPS).toEqual(["interrupted", "failed", "stopped", "cancelled", "succeeded"]);
    expect(ATTENTION_GROUPS).toEqual(["interrupted", "failed"]);
    expect(
      ["failed", "interrupted", "stopped", "cancelled", "succeeded", null].map((status) =>
        needsAttention(status),
      ),
    ).toEqual([true, true, false, false, false, false]);
    expect(needsAttention("failed", "resolved")).toBe(false);
    expect(needsAttention("failed", "open")).toBe(true);
    expect(needsAttention("failed", null)).toBe(true);
    expect(
      countOpenAttention([
        { status: "interrupted" },
        { status: "failed", attention: "resolved" },
        { status: "failed", error: { type: "ZombieRun" } },
        { status: "stopped" },
      ]),
    ).toBe(2);
  });

  it("rolls a collapsed tree node up to Failed > Interrupted > Running > Queued only", () => {
    expect(treeRollup(["succeeded", "queued", "running"])).toBe("running");
    expect(treeRollup(["interrupted", "failed"])).toBe("failed");
    expect(treeRollup(["queued", "interrupted"])).toBe("interrupted");
    expect(treeRollup(["succeeded", "stopped", "cancelled"])).toBeNull();
    expect(treeRollup(["pending"])).toBeNull();
  });

  it("rolls a summary up with settled states after the live ones", () => {
    expect(rollupStatus(["succeeded", "stopped"])).toBe("stopped");
    expect(rollupStatus(["succeeded", "cancelled"])).toBe("succeeded");
    expect(rollupStatus([])).toBe("none");
    expect(statusRank("failed")).toBeLessThan(statusRank("succeeded"));
  });
});
