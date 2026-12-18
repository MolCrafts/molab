/**
 * What the run Overview says, as data (owner decision 2: the Overview is
 * operational). The readout strip, the one verdict sentence, the cause of a
 * failed or interrupted attempt, its supersession, the action set and one line
 * per attempt — all read off the run's records and its attempt's metrics,
 * printed through the one formatter. Pure: no React, no fetching.
 */

import { attemptStatus, type StatusKey, statusWord } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import type { MetricRecordSample } from "@/lib/contribution-types";
import {
  attemptsSeconds,
  formatClock,
  formatDateTime,
  formatDuration,
  formatJobRange,
  formatRelative,
  formatStep,
  formatValue,
  jobIdsOf,
  parseInstant,
} from "@/lib/format";

// ── Metric facts ─────────────────────────────────────────────────────────────

/** What an attempt's metric records say about its progress. */
export interface MetricFacts {
  /** The largest step any series reached. */
  lastStep: number | null;
  /** The largest step of an evaluation (`eval/…`) series: the checkpoint a resume restarts from. */
  lastEvalStep: number | null;
  /** The newest wall-clock stamp: the last time molab heard from the attempt's metrics. */
  lastWall: string | null;
  /** The newest steps-per-second reading, and whether it is per seed. */
  speed: number | null;
  speedPerSeed: boolean;
}

export const NO_FACTS: MetricFacts = {
  lastStep: null,
  lastEvalStep: null,
  lastWall: null,
  speed: null,
  speedPerSeed: false,
};

const SPEED_KEY = /steps?_per_s/i;
const EVAL_KEY = /(^|\/)eval(\/|_|$)/i;

export const metricFacts = (records: readonly MetricRecordSample[] | undefined): MetricFacts => {
  if (!records || records.length === 0) return NO_FACTS;
  let lastStep: number | null = null;
  let lastEvalStep: number | null = null;
  let wall = Number.NEGATIVE_INFINITY;
  let speed: { step: number; value: number; perSeed: boolean } | null = null;
  for (const record of records) {
    const step = typeof record.s === "number" ? record.s : null;
    if (step !== null) {
      if (lastStep === null || step > lastStep) lastStep = step;
      if (EVAL_KEY.test(record.k) && (lastEvalStep === null || step > lastEvalStep))
        lastEvalStep = step;
    }
    const at = record.w ? Date.parse(record.w) : Number.NaN;
    if (Number.isFinite(at) && at > wall) wall = at;
    if (SPEED_KEY.test(record.k) && typeof record.v === "number") {
      const order = step ?? (Number.isFinite(at) ? at : 0);
      if (!speed || order >= speed.step)
        speed = { step: order, value: record.v, perSeed: /per_seed/i.test(record.k) };
    }
  }
  return {
    lastStep,
    lastEvalStep,
    lastWall: Number.isFinite(wall) ? new Date(wall).toISOString() : null,
    speed: speed?.value ?? null,
    speedPerSeed: speed?.perSeed ?? false,
  };
};

// ── Attempt facts ────────────────────────────────────────────────────────────

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** "n239", "arrhenius3": the machine an attempt ran on, without its domain. */
export const attemptHost = (attempt: ExecutionRecordSummary | null | undefined): string | null => {
  const host =
    text(attempt?.executor?.host) ??
    text(attempt?.environment?.host) ??
    text(attempt?.executor?.node);
  return host ? (host.split(".")[0] ?? host) : null;
};

/** The error's message, when the attempt sealed one. */
export const errorMessage = (attempt: ExecutionRecordSummary | null | undefined): string | null =>
  text(attempt?.error?.message);

/**
 * When molab last heard the attempt's heartbeat: the reaper's `heartbeat_at`,
 * or, in a record sealed before it wrote one, the age its message states
 * ("heartbeat is 9240s old") counted back from when it sealed.
 */
export const heartbeatAt = (attempt: ExecutionRecordSummary | null | undefined): string | null => {
  const error = attempt?.error;
  const recorded = text(error?.heartbeat_at) ?? text(error?.heartbeatAt);
  if (recorded) return recorded;
  const age = /heartbeat is (\d+(?:\.\d+)?)s old/.exec(text(error?.message) ?? "")?.[1];
  const sealed = parseInstant(text(error?.timestamp) ?? attempt?.finishedAt ?? null);
  return age && sealed !== null ? new Date(sealed - Number(age) * 1000).toISOString() : null;
};

/** A run's step limit, and whether it is where the stop rule is first applied. */
export const stepLimit = (
  params: Readonly<Record<string, unknown>> | undefined,
): { step: number; stopRule: boolean } | null => {
  for (const key of ["min_step", "max_step", "max_steps", "step_limit", "steps"]) {
    const raw = params?.[key];
    const step = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
    if (Number.isFinite(step) && step > 0) return { step, stopRule: key === "min_step" };
  }
  return null;
};

/** The run's job ids, as one range ("6835667–71"), and how many there are. */
export const runJobs = (
  params: Readonly<Record<string, unknown>> | undefined,
): { label: string; count: number } => {
  const ids = jobIdsOf(params?.job ?? params?.jobs ?? params?.job_id ?? params?.job_ids);
  return { label: formatJobRange(ids), count: ids.length };
};

/** "resumed from e01", "rerun of e01", "first attempt". */
export const attemptOrigin = (attempt: ExecutionRecordSummary): string => {
  const base = attempt.basedOnExecutionId;
  if (!base) return "first attempt";
  if (attempt.mode === "resume") return `resumed from ${base}`;
  if (attempt.mode === "reproduce") return `reproduces ${base}`;
  return `rerun of ${base}`;
};

// ── The readout strip ────────────────────────────────────────────────────────

export interface Readout {
  key: string;
  label: string;
  value: string;
  sub: string;
}

export interface OverviewInput {
  run: Pick<RunSummary, "parameters" | "executionHistory" | "attention" | "supersededBy">;
  /** The attempt the page shows. */
  attempt: ExecutionRecordSummary | null;
  facts: MetricFacts;
  now: number;
}

const statusSub = (key: StatusKey, input: OverviewInput): string => {
  if (key === "stopped") return "Not converged";
  if (key === "running") {
    const host = attemptHost(input.attempt);
    return host ? `on ${host}` : "";
  }
  if (key === "queued") return "Waiting for resources";
  if (key === "failed" || key === "interrupted") {
    if (input.run.attention === "resolved") return "Resolved";
    if (input.run.supersededBy) return "Superseded by a rerun";
  }
  return "";
};

/** When molab last heard from the attempt, and from where. */
export const lastHeard = (
  attempt: ExecutionRecordSummary | null,
  facts: MetricFacts,
): string | null =>
  heartbeatAt(attempt) ??
  attempt?.lastActivityAt ??
  facts.lastWall ??
  attempt?.finishedAt ??
  attempt?.startedAt ??
  null;

export const readouts = (input: OverviewInput): Readout[] => {
  const { run, attempt, facts, now } = input;
  const key = attemptStatus(attempt);
  const history = run.executionHistory;
  const live = key === "running" || key === "queued";
  const scoped = attempt ? history.slice(0, history.indexOf(attempt) + 1) : history;
  const seconds = attemptsSeconds(scoped, now);
  const first = scoped.find((item) => item.startedAt) ?? null;
  const heard = lastHeard(attempt, facts);
  const host = attemptHost(attempt);
  const ended = live ? "" : formatDateTime(attempt?.finishedAt);
  return [
    { key: "status", label: "Status", value: statusWord(key), sub: statusSub(key, input) },
    {
      key: "duration",
      label: "Duration",
      value: key === "queued" ? "" : formatDuration(seconds),
      sub:
        key === "running"
          ? "so far"
          : scoped.length > 1 && seconds !== null
            ? `sum of ${scoped.length} attempts`
            : "",
    },
    {
      key: "started",
      label: "Started",
      value: formatDateTime(first?.startedAt),
      sub: key === "queued" && attempt ? `submitted ${formatDateTime(attempt.createdAt)}` : "",
    },
    {
      key: "ended",
      label: "Ended",
      value: ended,
      sub: key === "interrupted" && ended ? "marked by molab" : "",
    },
    { key: "attempts", label: "Attempts", value: String(history.length), sub: "" },
    {
      key: "heard",
      label: "Last heard",
      value: live ? formatRelative(heard, now) : formatDateTime(heard),
      // One attempt: where it ran; several: which attempt it was.
      sub: live
        ? heard
          ? "live"
          : ""
        : history.length > 1 && attempt
          ? `from ${attempt.executionId}`
          : host
            ? `from ${host}`
            : "",
    },
    {
      key: "speed",
      label: "Steps/s",
      value: formatValue(facts.speed),
      sub: facts.speed !== null && facts.speedPerSeed ? "per seed" : "",
    },
  ];
};

// ── The verdict ──────────────────────────────────────────────────────────────

/** The sentence a running attempt's Overview leads with. */
export const progressSentence = (input: OverviewInput): string => {
  const { facts, now } = input;
  const limit = stepLimit(input.run.parameters);
  const at = facts.lastStep;
  if (at === null) {
    const heard = lastHeard(input.attempt, facts);
    return heard ? `Working now; last heard ${formatRelative(heard, now)}.` : "Working now.";
  }
  if (!limit) return `At step ${formatStep(at)}.`;
  const remaining = Math.max(0, limit.step - at);
  const eta =
    facts.speed && facts.speed > 0 && remaining > 0 ? formatDuration(remaining / facts.speed) : "";
  if (limit.stopRule)
    return `At step ${formatStep(at)} of ${formatStep(limit.step)}. The stop rule is checked at step ${formatStep(limit.step)}${eta ? `, in about ${eta} at the current speed` : ""}.`;
  return `At step ${formatStep(at)} of ${formatStep(limit.step)}${eta ? `; about ${eta} to go at the current speed` : ""}.`;
};

/** The sentence a queued attempt's Overview leads with. */
export const queuedSentence = (input: OverviewInput): string => {
  const jobs = runJobs(input.run.parameters);
  if (jobs.count > 1)
    return `Waiting for resources: the scheduler has not started any of the ${jobs.count} jobs (${jobs.label}) yet.`;
  if (jobs.count === 1)
    return `Waiting for resources: the scheduler has not started job ${jobs.label} yet.`;
  const since = formatDateTime(input.attempt?.createdAt);
  return since ? `Waiting for the scheduler since ${since}.` : "Waiting for the scheduler.";
};

/** Why a failed or interrupted attempt ended, in one or two sentences. */
export const causeSentence = (input: OverviewInput): string => {
  const { attempt, facts } = input;
  const key = attemptStatus(attempt);
  const host = attemptHost(attempt);
  if (key === "interrupted") {
    const heartbeat = heartbeatAt(attempt) ?? facts.lastWall;
    const parts = [
      `Lost contact${facts.lastStep !== null ? ` after step ${formatStep(facts.lastStep)}` : ""}${host ? ` on ${host}` : ""}.`,
      heartbeat
        ? `Last heartbeat ${formatDateTime(heartbeat)}${attempt?.finishedAt ? `; molab marked it interrupted at ${formatClock(attempt.finishedAt)}` : ""}.`
        : "",
      facts.lastEvalStep !== null ? `Last evaluation: step ${formatStep(facts.lastEvalStep)}.` : "",
    ];
    return parts.filter(Boolean).join(" ");
  }
  const seconds =
    attempt?.startedAt && attempt.finishedAt
      ? ((parseInstant(attempt.finishedAt) ?? 0) - (parseInstant(attempt.startedAt) ?? 0)) / 1000
      : null;
  const after = seconds !== null ? `Ended ${formatDuration(seconds)} after start` : "Ended";
  const message = errorMessage(attempt);
  return message
    ? `${after}: ${message.replace(/\.?$/, ".")} The log may say why.`
    : `${after} without recording why. The log may say why.`;
};

/** The rerun's job ids as people read them: "6835667,…,6835671" → "6835667–71". */
export const rerunJobLabel = (superseded: RunSummary["supersededBy"]): string =>
  formatJobRange(jobIdsOf(superseded?.jobLabel));

/** What the rerun reached: "stopped at step 500 000", "succeeded in 5 h 37 m". */
const rerunOutcome = (
  superseded: NonNullable<RunSummary["supersededBy"]>,
  rerun: Pick<RunSummary, "parameters" | "executionHistory"> | null,
  now: number,
): { word: string; step: number | null; outcome: string } => {
  const key = rerun ? attemptStatus(rerun.executionHistory.at(-1)) : null;
  const word = statusWord(key ?? superseded.status).toLowerCase();
  const limit = stepLimit(rerun?.parameters);
  const seconds = rerun ? attemptsSeconds(rerun.executionHistory, now) : null;
  const reached =
    (key ?? superseded.status) === "stopped" || (key ?? superseded.status) === "succeeded";
  const step = reached && limit ? limit.step : null;
  const outcome =
    (key ?? superseded.status) === "stopped" && limit
      ? `${word} at step ${formatStep(limit.step)}`
      : seconds !== null
        ? `${word} in ${formatDuration(seconds)}`
        : word;
  return { word, step, outcome };
};

export const supersededSentence = (
  superseded: NonNullable<RunSummary["supersededBy"]>,
  rerun: Pick<RunSummary, "parameters" | "executionHistory"> | null,
  now: number,
): string =>
  `Superseded: rerun ${rerunJobLabel(superseded) || "a later run"} with the same parameters ${rerunOutcome(superseded, rerun, now).outcome}.`;

/** The Resume dialog's note: resuming would redo what the rerun already did. */
export const rerunNote = (
  superseded: NonNullable<RunSummary["supersededBy"]>,
  rerun: Pick<RunSummary, "parameters" | "executionHistory"> | null,
  now: number,
): string => {
  const label = rerunJobLabel(superseded) || "a later run";
  const { step, outcome } = rerunOutcome(superseded, rerun, now);
  const did =
    step !== null
      ? `already reached step ${formatStep(step)} with the same parameters`
      : `with the same parameters ${outcome}`;
  return `Rerun ${label} ${did}. Resuming repeats that work.`;
};

// ── Actions ──────────────────────────────────────────────────────────────────

export type OverviewAction =
  | "continue"
  | "resume"
  | "cancel"
  | "resolve"
  | "openLog"
  | "openRerun"
  | "schedulerMessage"
  | "openMetrics";

/** The actions one status offers, in the order they are drawn. */
export const overviewActions = (
  key: StatusKey,
  run: Pick<RunSummary, "attention" | "supersededBy">,
  has: { metrics: boolean; message: boolean },
): OverviewAction[] => {
  const open = run.attention !== "resolved";
  const rerun = run.supersededBy ? (["openRerun"] as const) : [];
  const message = has.message ? (["schedulerMessage"] as const) : [];
  const metrics = has.metrics ? (["openMetrics"] as const) : [];
  switch (key) {
    case "stopped":
      return ["continue", ...metrics];
    case "running":
      return ["cancel", ...metrics];
    case "queued":
      return ["cancel", ...message];
    case "interrupted":
      return ["resume", ...(open ? (["resolve"] as const) : []), ...rerun, ...message, ...metrics];
    case "failed":
      return ["openLog", ...(open ? (["resolve"] as const) : []), ...rerun];
    case "cancelled":
      return ["resume", ...metrics];
    default:
      return [...metrics];
  }
};

// ── One line per attempt ─────────────────────────────────────────────────────

/** One sentence of what an attempt did, from its record, metrics and products. */
export const attemptSentence = (
  attempt: ExecutionRecordSummary,
  facts: MetricFacts,
  products: number,
): string => {
  const key = attemptStatus(attempt);
  const reached = facts.lastStep !== null ? `step ${formatStep(facts.lastStep)}` : null;
  const registered =
    products > 0
      ? `${products} ${products === 1 ? "product" : "products"} registered.`
      : "No results recorded.";
  switch (key) {
    case "running":
      return facts.lastEvalStep !== null
        ? `Running; last evaluation read at step ${formatStep(facts.lastEvalStep)}.`
        : reached
          ? `Running; at ${reached}.`
          : "Running.";
    case "queued":
      return "Submitted; the scheduler has not started it yet.";
    case "interrupted": {
      const heartbeat = heartbeatAt(attempt) ?? facts.lastWall;
      return `${reached ? `Reached ${reached}; the` : "The"} heartbeat stopped${heartbeat ? ` at ${formatClock(heartbeat)}` : ""} and never resumed.`;
    }
    case "failed":
      return errorMessage(attempt) ?? "Stopped with an error.";
    case "cancelled":
      return `${reached ? `Reached ${reached}, then cancelled` : "Cancelled"}${attempt.finishedAt ? ` at ${formatDateTime(attempt.finishedAt)}` : ""}. ${registered}`;
    default: {
      const why = text(attempt.outcomeReason);
      if (why) return `${why} ${products > 0 ? registered : ""}`.trim();
      return reached ? `Reached ${reached}. ${registered}` : registered;
    }
  }
};
