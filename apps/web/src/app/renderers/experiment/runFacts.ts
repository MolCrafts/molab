/**
 * What every experiment view says about one run, derived once and without
 * React: its label and job id (built from its parameters), kind and system,
 * the status it shows, how long its attempts ran, when it finished, and
 * whether it is in the open-attention set. Pure.
 */

import { isOpenAttention, latestStatus, type StatusKey } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { attemptsSeconds, buildRunLabel, parseInstant } from "@/lib/format";

export type FactRun = Pick<
  RunSummary,
  | "id"
  | "name"
  | "projectId"
  | "experimentId"
  | "parameters"
  | "executionHistory"
  | "finishedAt"
  | "updatedAt"
  | "attention"
  | "supersededBy"
  | "resolution"
>;

export interface RunFacts {
  run: FactRun;
  id: string;
  label: string;
  jobId: string;
  kind: string | null;
  system: string | null;
  status: StatusKey;
  attempts: number;
  /** Summed attempt run time, seconds; null when no attempt started. */
  seconds: number | null;
  /** When the run last finished, else when it last moved; epoch ms. */
  finished: number | null;
  open: boolean;
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value !== ""
    ? value
    : typeof value === "number"
      ? String(value)
      : null;

/** When the run's latest attempt finished, or the newest instant any attempt moved. */
const finishedOf = (run: FactRun): number | null => {
  const finished = parseInstant(run.finishedAt);
  if (finished !== null) return finished;
  let best: number | null = null;
  for (const attempt of run.executionHistory) {
    for (const at of [attempt.finishedAt, attempt.startedAt, attempt.createdAt]) {
      const ms = parseInstant(at);
      if (ms !== null && (best === null || ms > best)) best = ms;
    }
  }
  return best ?? parseInstant(run.updatedAt);
};

export const runFacts = (run: FactRun, now = Date.now()): RunFacts => {
  const { label, jobId } = buildRunLabel(run.parameters, run.name || run.id);
  const latest = run.executionHistory.at(-1);
  return {
    run,
    id: run.id,
    label,
    jobId,
    kind: text(run.parameters?.kind),
    system: text(run.parameters?.system),
    status: latestStatus(run.executionHistory),
    attempts: run.executionHistory.length,
    seconds: attemptsSeconds(run.executionHistory, now),
    finished: finishedOf(run),
    open: latest ? isOpenAttention({ ...latest, attention: run.attention ?? null }) : false,
  };
};

/** Newest first; a run that never moved goes last. */
export const byFinishedDesc = (a: RunFacts, b: RunFacts): number =>
  (b.finished ?? -Infinity) - (a.finished ?? -Infinity);

/** Values in reading order: numbers inside names compare as numbers (dp5 < dp25). */
export const naturalCompare = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** A column of the experiment's Runs table. */
export type SortKey = "run" | "job" | "attempts" | "duration" | "metric" | "finished";

/** Rows in a column's order; empty values sort last whichever way. */
export const orderFacts = (
  facts: readonly RunFacts[],
  key: SortKey,
  desc: boolean,
  metricValue: (fact: RunFacts) => number | null,
): RunFacts[] => {
  const value = (fact: RunFacts): number | string | null => {
    switch (key) {
      case "run":
        return fact.label;
      case "job":
        return fact.jobId;
      case "attempts":
        return fact.attempts;
      case "duration":
        return fact.seconds;
      case "metric":
        return metricValue(fact);
      default:
        return fact.finished;
    }
  };
  return [...facts].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left === null || left === "") return right === null || right === "" ? 0 : 1;
    if (right === null || right === "") return -1;
    const order =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : naturalCompare(String(left), String(right));
    return desc ? -order : order;
  });
};

/**
 * The runs whose metrics the table reads: the first rows in the order shown,
 * up to the read limit. Sorting by the metric itself cannot decide what to
 * read (its values come from the read), so that order reads by Finished.
 */
export const runsToRead = (
  shown: readonly RunFacts[],
  sort: { key: SortKey; desc: boolean },
  limit: number,
): string[] =>
  (sort.key === "metric"
    ? orderFacts(shown, "finished", true, () => null)
    : orderFacts(shown, sort.key, sort.desc, () => null)
  )
    .slice(0, limit)
    .map((fact) => fact.id);
