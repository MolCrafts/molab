// ─────────────────────────────────────────────────────────────────────────────
// The experiment Parameters tab as data, derived without React. Every key the
// runs set falls in one of three sections:
//
// - Parameters: set on more than one run. Each value is a tag with its run
//   count and its runs by status; a key with many one-off values (job ids)
//   says "7 values across 8 runs" and names any value two runs share.
// - Identifier: a job id key that is unique to each run, so not compared.
// - Set on one run: the value, and the run that set it.
// ─────────────────────────────────────────────────────────────────────────────

import {
  type OutcomeSegment,
  outcomeSegments,
} from "@/app/renderers/experiment/experimentOverviewModel";
import { naturalCompare, type RunFacts } from "@/app/renderers/experiment/runFacts";
import { formatStepShort } from "@/lib/format";

/** Keys that name a scheduler job: identifiers, not parameters, when unique to each run. */
const JOB_KEYS = new Set(["job", "jobs", "job_id", "job_ids"]);
/** Beyond this many distinct values a key is summarised rather than listed. */
const MAX_TAGS = 6;

export const parameterText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isInteger(value) && Math.abs(value) >= 1000
      ? formatStepShort(value)
      : String(value);
  }
  if (typeof value === "string") return value.includes(",") ? value.split(",").join(", ") : value;
  if (Array.isArray(value)) return value.map(parameterText).join(", ");
  return JSON.stringify(value);
};

export interface ValueTag {
  /** The raw value as a filter token would name it. */
  raw: string;
  text: string;
  count: number;
  statuses: OutcomeSegment[];
}

export interface ParameterRow {
  key: string;
  varies: boolean;
  /** Listed values; empty when `summary` is set. */
  tags: ValueTag[];
  /** "7 values across 8 runs", for a key with many one-off values. */
  summary: string | null;
  /** A value more than one run shares, when the rest are one-off: "6852172 is set on 2 runs". */
  shared: { raw: string; count: number } | null;
  /** "14 runs", "12 runs, not set on 2", "7 train-monitor runs". */
  scope: string;
}

export interface SingleRow {
  key: string;
  text: string;
  run: RunFacts;
}

export interface ParametersModel {
  parameters: ParameterRow[];
  identifiers: ParameterRow[];
  single: SingleRow[];
}

const rawOf = (value: unknown): string =>
  typeof value === "string"
    ? value
    : value === null || value === undefined
      ? ""
      : JSON.stringify(value);

const isSet = (value: unknown): boolean => value !== null && value !== undefined && value !== "";

const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`;

export const parametersModel = (facts: readonly RunFacts[]): ParametersModel => {
  const keys = [...new Set(facts.flatMap((fact) => Object.keys(fact.run.parameters ?? {})))];
  const parameters: ParameterRow[] = [];
  const identifiers: ParameterRow[] = [];
  const single: SingleRow[] = [];
  for (const key of keys) {
    const setOn = facts.filter((fact) => isSet(fact.run.parameters?.[key]));
    if (setOn.length === 0) continue;
    if (setOn.length === 1) {
      const run = setOn[0] as RunFacts;
      single.push({ key, text: parameterText(run.run.parameters?.[key]), run });
      continue;
    }
    const byValue = new Map<string, { value: unknown; runs: RunFacts[] }>();
    for (const fact of setOn) {
      const value = fact.run.parameters?.[key];
      const raw = rawOf(value);
      const entry = byValue.get(raw) ?? { value, runs: [] };
      entry.runs.push(fact);
      byValue.set(raw, entry);
    }
    const numeric = [...byValue.values()].every((entry) => typeof entry.value === "number");
    const tags = [...byValue]
      .map(([raw, entry]) => ({
        raw,
        text: parameterText(entry.value),
        count: entry.runs.length,
        statuses: outcomeSegments(entry.runs),
        value: entry.value,
      }))
      .sort((a, b) =>
        numeric
          ? (a.value as number) - (b.value as number)
          : b.count - a.count || naturalCompare(a.text, b.text),
      )
      .map(({ value: _value, ...tag }) => tag);
    const kinds = [...new Set(setOn.map((fact) => fact.kind ?? ""))];
    const oneKind = kinds.length === 1 && kinds[0] ? kinds[0] : null;
    const missing = facts.length - setOn.length;
    const varies = byValue.size > 1;
    const unique = byValue.size === setOn.length;
    const summarised = byValue.size > MAX_TAGS;
    const sharedTag = summarised ? tags.find((tag) => tag.count > 1) : undefined;
    const row: ParameterRow = {
      key,
      varies,
      tags: summarised ? [] : tags,
      summary: summarised ? `${byValue.size} values across ${plural(setOn.length, "run")}` : null,
      shared: sharedTag ? { raw: sharedTag.raw, count: sharedTag.count } : null,
      scope:
        varies && !(unique && JOB_KEYS.has(key))
          ? `${plural(setOn.length, "run")}${missing > 0 && missing < setOn.length / 2 ? `, not set on ${missing}` : ""}`
          : oneKind
            ? `${setOn.length} ${oneKind} runs`
            : plural(setOn.length, "run"),
    };
    if (unique && JOB_KEYS.has(key)) {
      identifiers.push({
        ...row,
        tags: [],
        summary: `${byValue.size} values across ${plural(setOn.length, "run")}`,
        shared: null,
      });
    } else {
      parameters.push(row);
    }
  }
  // kind first; then listed varying keys by how many runs set them; then
  // summarised ones; then constants.
  const setCount = (row: ParameterRow): number =>
    facts.filter((fact) => isSet(fact.run.parameters?.[row.key])).length;
  const rank = (row: ParameterRow): number =>
    row.key === "kind" ? 0 : !row.varies ? 3 : row.summary ? 2 : 1;
  parameters.sort(
    (a, b) => rank(a) - rank(b) || setCount(b) - setCount(a) || naturalCompare(a.key, b.key),
  );
  identifiers.sort((a, b) => naturalCompare(a.key, b.key));
  single.sort((a, b) => naturalCompare(a.key, b.key));
  return { parameters, identifiers, single };
};
