/**
 * What every experiment view says about one run, derived once and without
 * React: its label and job id (built from its parameters), kind and system,
 * the status it shows, how long its attempts ran, when it finished, and
 * whether it is in the open-attention set. Pure.
 */

import { isOpenAttention, latestStatus, type StatusKey } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { attemptsSeconds, buildRunLabel, parseInstant } from "@/lib/format";
import { THIN_SPACE } from "@/lib/format/numbers";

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

export const factsOf = (runs: readonly FactRun[], now = Date.now()): RunFacts[] =>
  runs.map((run) => runFacts(run, now));

const NUMBER = /(\d+(?:\.\d+)?)/;

/** A text cut at its numbers, digit groups joined: ["dp", "20000", ""]. */
const numberParts = (text: string): string[] =>
  text.replace(new RegExp(`(?<=\\d)${THIN_SPACE}(?=\\d)`, "g"), "").split(NUMBER);

/** Values in reading order: numbers inside names compare as numbers (dp5 < dp25, 1.25 < 1.5). */
export const naturalCompare = (a: string, b: string): number => {
  const right = numberParts(b);
  // `split` with a capture puts the numbers at the odd places of both texts.
  for (const [index, part] of numberParts(a).entries()) {
    const other = right[index];
    if (other === undefined) return 1;
    const order =
      index % 2 === 1
        ? Number(part) - Number(other)
        : part.localeCompare(other, undefined, { sensitivity: "base" });
    if (order !== 0) return order;
  }
  return right.length > numberParts(a).length ? -1 : 0;
};

/** Rows by one column's value; empty values sort last whichever way. */
export const orderFacts = (
  facts: readonly RunFacts[],
  value: (fact: RunFacts) => number | string | null,
  desc: boolean,
): RunFacts[] =>
  [...facts].sort((a, b) => {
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
