import { describe, expect, it } from "@rstest/core";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import type { MetricRecordSample } from "@/lib/contribution-types";
import { formatClock, formatDateTime } from "@/lib/format";
import {
  attemptOrigin,
  causeSentence,
  heartbeatAt,
  metricFacts,
  NO_FACTS,
  rerunNote,
  supersededSentence,
} from "./runOps";

// Shapes follow the real distil-mace-les runs (train-monitor 6852861, 6843335).
const attempt = (over: Partial<ExecutionRecordSummary> = {}): ExecutionRecordSummary => ({
  executionId: "e01",
  mode: "initial",
  createdAt: "2026-12-17T10:54:00Z",
  startedAt: "2026-12-17T10:54:00Z",
  finishedAt: "2026-12-17T12:15:00Z",
  status: "cancelled",
  basedOnExecutionId: null,
  executor: { kind: "local", host: "n401.hpc.example" },
  environment: {},
  error: null,
  ...over,
});

const run = (over: Partial<RunSummary> = {}): RunSummary =>
  ({
    id: "r1",
    name: "r1",
    title: "train-monitor · peo_dp25_n4 · 500k",
    path: "projects/p/experiments/e/runs/r1",
    status: "succeeded",
    summary: "",
    updatedAt: "",
    projectId: "p",
    experimentId: "e",
    definitionHash: "sha256:abc",
    parameters: {
      kind: "train-monitor",
      system: "peo_dp25_n4",
      min_step: 500000,
      window: 250000,
      tol: 0.1,
      job: "6852861",
    },
    executionHistory: [],
    ...over,
  }) as RunSummary;

const scalar = (k: string, s: number, v: number, w: string): MetricRecordSample => ({
  t: "scalar",
  k,
  s,
  v,
  w,
});

const STOPPED_E02 = attempt({
  executionId: "e02",
  mode: "resume",
  basedOnExecutionId: "e01",
  createdAt: "2026-12-17T13:10:05Z",
  startedAt: "2026-12-17T13:10:05Z",
  finishedAt: "2026-12-17T13:10:24Z",
  status: "succeeded",
  displayStatus: "stopped",
  executor: { kind: "local", host: "arrhenius3.hpc.arrhenius.naiss.se" },
  outcomeReason:
    "Stopped at step 500\u2009000: eval F RMSE fell 43.9\u2009% over the last 250\u2009000 steps; the stop rule needs less than 10\u2009%.",
});

describe("metric facts", () => {
  it("reads the last step, the last evaluation, the newest clock and the speed", () => {
    const facts = metricFacts([
      scalar("train/F_RMSE", 450001, 140, "2026-12-17T11:49:00Z"),
      scalar("eval/F_RMSE", 450000, 137.9, "2026-12-17T11:49:30Z"),
      scalar("speed/steps_per_s_per_seed", 450001, 10.9, "2026-12-17T11:49:10Z"),
    ]);
    expect(facts).toEqual({
      lastStep: 450001,
      lastEvalStep: 450000,
      lastWall: "2026-12-17T11:49:30.000Z",
      speed: 10.9,
      speedPerSeed: true,
    });
    expect(metricFacts([])).toBe(NO_FACTS);
  });
});

describe("an interrupted attempt", () => {
  const interrupted = attempt({
    status: "failed",
    displayStatus: "interrupted",
    startedAt: "2026-12-16T23:49:00Z",
    finishedAt: "2026-12-17T12:15:00Z",
    executor: { kind: "local", host: "n239" },
    error: {
      type: "ZombieRun",
      message: "heartbeat is 9240s old (threshold 600s)",
      heartbeat_at: "2026-12-17T08:41:00Z",
    },
  });
  const superseded = { runId: "r2", jobLabel: "6853500", status: "succeeded" };
  const rerun = run({
    id: "r2",
    parameters: { kind: "train-monitor", min_step: 100000, job: "6853500" },
    executionHistory: [attempt({ status: "succeeded", displayStatus: "stopped" })],
  });
  const now = Date.parse("2026-12-18T10:00:00Z");

  it("names the lost contact, the heartbeat and the last evaluation", () => {
    expect(causeSentence(interrupted, { ...NO_FACTS, lastStep: 71001, lastEvalStep: 70000 })).toBe(
      // Wall-clock times in the machine's zone: 17 Dec 09:41 and 13:15 in Stockholm.
      `Lost contact after step 71\u2009001 on n239. Last heartbeat ${formatDateTime("2026-12-17T08:41:00Z")}; molab marked it interrupted at ${formatClock("2026-12-17T12:15:00Z")}. Last evaluation: step 70\u2009000.`,
    );
  });

  it("names the rerun that redid its work, here and in the Resume dialog", () => {
    expect(supersededSentence(superseded, rerun, now)).toBe(
      "Superseded: rerun 6853500 with the same parameters stopped at step 100\u2009000.",
    );
    expect(rerunNote(superseded, rerun, now)).toBe(
      "Rerun 6853500 already reached step 100\u2009000 with the same parameters. Resuming repeats that work.",
    );
  });
});

describe("heartbeat", () => {
  it("is the reaper's record, or the age its message states before it recorded one", () => {
    const sealed = attempt({
      status: "failed",
      error: {
        type: "ZombieRun",
        message: "… and its directory's heartbeat is 12840s old (threshold 600s).",
        timestamp: "2026-12-17T12:15:00+00:00",
      },
    });
    expect(heartbeatAt(sealed)).toBe("2026-12-17T08:41:00.000Z");
    const recorded = attempt({
      error: { type: "ZombieRun", message: "", heartbeat_at: "2026-12-17T08:41:00+00:00" },
    });
    expect(heartbeatAt(recorded)).toBe("2026-12-17T08:41:00+00:00");
    expect(heartbeatAt(attempt())).toBeNull();
  });
});

describe("attempt lines", () => {
  it("say where an attempt came from", () => {
    expect(attemptOrigin(STOPPED_E02)).toBe("resumed from e01");
    expect(attemptOrigin(attempt())).toBe("first attempt");
  });
});
