import { describe, expect, it } from "@rstest/core";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import type { MetricRecordSample } from "@/lib/contribution-types";
import { formatClock, formatDateTime } from "@/lib/format";
import {
  attemptOrigin,
  attemptSentence,
  causeSentence,
  heartbeatAt,
  metricFacts,
  NO_FACTS,
  type OverviewInput,
  overviewActions,
  progressSentence,
  queuedSentence,
  readouts,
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

describe("readouts", () => {
  it("say a stopped run's state, total duration and where it was last heard from", () => {
    const e01 = attempt();
    const input: OverviewInput = {
      run: run({ executionHistory: [e01, STOPPED_E02] }),
      attempt: STOPPED_E02,
      facts: { ...NO_FACTS, speed: 10.94, speedPerSeed: true },
      now: Date.parse("2026-12-18T10:00:00Z"),
    };
    const strip = Object.fromEntries(readouts(input).map((item) => [item.key, item]));
    expect([strip.status?.value, strip.status?.sub]).toEqual(["Stopped", "Not converged"]);
    expect([strip.duration?.value, strip.duration?.sub]).toEqual(["1 h 21 m", "sum of 2 attempts"]);
    expect(strip.attempts?.value).toBe("2");
    expect(strip.heard?.sub).toBe("from e02");
    expect([strip.speed?.value, strip.speed?.sub]).toEqual(["10.9", "per seed"]);
  });

  it("say a live attempt's progress against its stop rule", () => {
    const live = attempt({ status: "running", finishedAt: null });
    const input: OverviewInput = {
      run: run({ executionHistory: [live] }),
      attempt: live,
      facts: { ...NO_FACTS, lastStep: 450001, speed: 10.9, speedPerSeed: true },
      now: Date.parse("2026-12-17T11:50:00Z"),
    };
    const strip = Object.fromEntries(readouts(input).map((item) => [item.key, item]));
    expect([strip.status?.value, strip.status?.sub]).toEqual(["Running", "on n401"]);
    expect(strip.duration?.sub).toBe("so far");
    expect(strip.ended?.value).toBe("");
    expect(progressSentence(input)).toBe(
      "At step 450\u2009001 of 500\u2009000. The stop rule is checked at step 500\u2009000, in about 1 h 16 m at the current speed.",
    );
  });

  it("say what a queued attempt waits for", () => {
    const queued = attempt({ status: "queued", startedAt: null, finishedAt: null });
    const input: OverviewInput = {
      run: run({
        parameters: { kind: "teacher-md", jobs: "6835667,6835668,6835669,6835670,6835671" },
        executionHistory: [queued],
      }),
      attempt: queued,
      facts: NO_FACTS,
      now: Date.parse("2026-12-16T17:40:00Z"),
    };
    expect(queuedSentence(input)).toBe(
      "Waiting for resources: the scheduler has not started any of the 5 jobs (6835667\u201371) yet.",
    );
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
  const input: OverviewInput = {
    run: run({ executionHistory: [interrupted], attention: "open", supersededBy: superseded }),
    attempt: interrupted,
    facts: { ...NO_FACTS, lastStep: 71001, lastEvalStep: 70000 },
    now: Date.parse("2026-12-18T10:00:00Z"),
  };

  it("names the lost contact, the heartbeat and the last evaluation", () => {
    expect(causeSentence(input)).toBe(
      // Wall-clock times in the machine's zone: 17 Dec 09:41 and 13:15 in Stockholm.
      `Lost contact after step 71\u2009001 on n239. Last heartbeat ${formatDateTime("2026-12-17T08:41:00Z")}; molab marked it interrupted at ${formatClock("2026-12-17T12:15:00Z")}. Last evaluation: step 70\u2009000.`,
    );
  });

  it("names the rerun that redid its work, here and in the Resume dialog", () => {
    expect(supersededSentence(superseded, rerun, input.now)).toBe(
      "Superseded: rerun 6853500 with the same parameters stopped at step 100\u2009000.",
    );
    expect(rerunNote(superseded, rerun, input.now)).toBe(
      "Rerun 6853500 already reached step 100\u2009000 with the same parameters. Resuming repeats that work.",
    );
  });

  it("offers Resume, Mark resolved while open, the rerun and the scheduler message", () => {
    expect(overviewActions("interrupted", input.run, { metrics: true, message: true })).toEqual([
      "resume",
      "resolve",
      "openRerun",
      "schedulerMessage",
      "openMetrics",
    ]);
    const resolved = { ...input.run, attention: "resolved" as const };
    expect(overviewActions("interrupted", resolved, { metrics: false, message: false })).toEqual([
      "resume",
      "openRerun",
    ]);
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

describe("actions by state", () => {
  it("stopped continues, live cancels, failed opens its log", () => {
    const plain = run();
    expect(overviewActions("stopped", plain, { metrics: true, message: false })).toEqual([
      "continue",
      "openMetrics",
    ]);
    expect(overviewActions("running", plain, { metrics: true, message: false })).toEqual([
      "cancel",
      "openMetrics",
    ]);
    expect(
      overviewActions("failed", { ...plain, attention: "open" }, { metrics: false, message: true }),
    ).toEqual(["openLog", "resolve"]);
  });
});

describe("attempt lines", () => {
  it("say where an attempt came from and what it did", () => {
    expect(attemptOrigin(STOPPED_E02)).toBe("resumed from e01");
    expect(attemptOrigin(attempt())).toBe("first attempt");
    expect(attemptSentence(STOPPED_E02, NO_FACTS, 1)).toBe(
      `${STOPPED_E02.outcomeReason} 1 product registered.`,
    );
  });
});
