/**
 * What a run's records and its attempt's metrics say in words: the cause of a
 * failed or interrupted attempt, its supersession, where an attempt came from
 * and what it did, printed through the one formatter. Pure: no React, no
 * fetching.
 */

import { attemptStatus, statusWord } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import type { MetricRecordSample } from "@/lib/contribution-types";
import {
  attemptsSeconds,
  formatClock,
  formatDateTime,
  formatDuration,
  formatJobRange,
  formatStep,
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

/** "resumed from e01", "rerun of e01", "first attempt". */
export const attemptOrigin = (attempt: ExecutionRecordSummary): string => {
  const base = attempt.basedOnExecutionId;
  if (!base) return "first attempt";
  if (attempt.mode === "resume") return `resumed from ${base}`;
  if (attempt.mode === "reproduce") return `reproduces ${base}`;
  return `rerun of ${base}`;
};

// ── What a run's end says ────────────────────────────────────────────────────

/** Why a failed or interrupted attempt ended, in one or two sentences. */
export const causeSentence = (attempt: ExecutionRecordSummary, facts: MetricFacts): string => {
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
