/**
 * The parameters of an experiment's runs, as data. Runs need not agree on
 * their keys: each key knows the runs that set it, its distinct values and how
 * the runs of each value ended. Dotted keys fall in groups by their first
 * segment. The experiment's and the run's Parameters tabs both read this. Pure.
 */

import { naturalCompare, type RunFacts } from "@/app/renderers/experiment/runFacts";
import type { StatusKey } from "@/app/status/vocabulary";
import { JOB_KEYS } from "@/lib/format";

/** A value exactly as it was set: two different values never read alike. */
export const parameterText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
};

export const isSet = (value: unknown): boolean =>
  value !== null && value !== undefined && value !== "";

/** A key that names a scheduler job says nothing about what was computed. */
export const isJobKey = (key: string): boolean => (JOB_KEYS as readonly string[]).includes(key);

export interface ParameterRun {
  id: string;
  parameters: Readonly<Record<string, unknown>>;
  status: StatusKey;
}

export const parameterRuns = (facts: readonly RunFacts[]): ParameterRun[] =>
  facts.map((fact) => ({
    id: fact.id,
    parameters: fact.run.parameters ?? {},
    status: fact.status,
  }));

export interface ParameterValue {
  value: unknown;
  text: string;
  runs: ParameterRun[];
  /** Every run with this value ended with an error. */
  failed: boolean;
}

/** `one`: set on a single run, so there is nothing to compare it with. */
export type ParameterSpread = "varies" | "same" | "one";

export interface ParameterKey {
  key: string;
  /** First segment of a dotted key ("barostat" of "barostat.tau"); the key itself otherwise. */
  head: string;
  tail: string;
  runs: ParameterRun[];
  values: ParameterValue[];
  spread: ParameterSpread;
}

const compareValues = (a: ParameterValue, b: ParameterValue): number =>
  typeof a.value === "number" && typeof b.value === "number"
    ? a.value - b.value
    : naturalCompare(a.text, b.text);

const valuesOf = (key: string, runs: readonly ParameterRun[]): ParameterValue[] => {
  const byValue = new Map<string, ParameterRun[]>();
  for (const run of runs) {
    const raw = JSON.stringify(run.parameters[key]);
    byValue.set(raw, [...(byValue.get(raw) ?? []), run]);
  }
  return [...byValue.values()]
    .map((members) => {
      const value = members[0]?.parameters[key];
      return {
        value,
        text: parameterText(value),
        runs: members,
        failed: members.every((run) => run.status === "failed"),
      };
    })
    .sort(compareValues);
};

export const parameterKeys = (runs: readonly ParameterRun[]): ParameterKey[] =>
  [...new Set(runs.flatMap((run) => Object.keys(run.parameters)))]
    .sort(naturalCompare)
    .flatMap((key): ParameterKey[] => {
      const setOn = runs.filter((run) => isSet(run.parameters[key]));
      if (setOn.length === 0) return [];
      const values = valuesOf(key, setOn);
      const [head = key, ...rest] = key.split(".");
      return [
        {
          key,
          head,
          tail: rest.join(".") || key,
          runs: setOn,
          values,
          spread: setOn.length === 1 ? "one" : values.length > 1 ? "varies" : "same",
        },
      ];
    });

export type ParameterSort = "failing" | "runs" | "values" | "name";

export interface ParameterGroup {
  head: string;
  keys: ParameterKey[];
  /** Runs that set any key of the group. */
  runCount: number;
}

const failingRuns = (entry: ParameterKey): number =>
  entry.values.reduce((sum, value) => sum + (value.failed ? value.runs.length : 0), 0);

const weightOf: Record<ParameterSort, (entry: ParameterKey) => number> = {
  failing: failingRuns,
  runs: (entry) => entry.runs.length,
  values: (entry) => entry.values.length,
  name: () => 0,
};

/** Keys by first segment, heaviest first; then what varies, then by name. */
export const parameterGroups = (
  keys: readonly ParameterKey[],
  sort: ParameterSort,
): ParameterGroup[] => {
  const weight = weightOf[sort];
  const varies = (entry: ParameterKey): number => (entry.spread === "varies" ? 1 : 0);
  const byWeight = (a: ParameterKey, b: ParameterKey): number =>
    weight(b) - weight(a) ||
    (sort === "name" ? 0 : varies(b) - varies(a)) ||
    naturalCompare(a.key, b.key);
  const heads = new Map<string, ParameterKey[]>();
  for (const entry of [...keys].sort(byWeight))
    heads.set(entry.head, [...(heads.get(entry.head) ?? []), entry]);
  // A Map keeps insertion order, so a group stands where its heaviest key does.
  return [...heads].map(([head, members]) => ({
    head,
    keys: members,
    runCount: new Set(members.flatMap((entry) => entry.runs.map((run) => run.id))).size,
  }));
};

/** Keys set on every run that sets `entry`, leaving out those nearly every run sets. */
export const alwaysSetWith = (
  entry: ParameterKey,
  keys: readonly ParameterKey[],
  total: number,
): ParameterKey[] =>
  keys.filter((other) => {
    if (other.key === entry.key || other.runs.length >= total / 2) return false;
    const setOn = new Set(other.runs.map((run) => run.id));
    return entry.runs.every((run) => setOn.has(run.id));
  });

/** What the experiment declares a parameter means. */
export const parameterMeaning = (
  space: Readonly<Record<string, unknown>> | null | undefined,
  key: string,
): string | null => {
  const entry = space?.[key];
  if (!entry || typeof entry !== "object" || !("description" in entry)) return null;
  return typeof entry.description === "string" ? entry.description.trim() || null : null;
};

export interface CloseRun<Run extends ParameterRun> {
  run: Run;
  /** Keys whose value is not the same in both runs, job ids left out. */
  differs: string[];
}

/** The runs nearest to `self` by parameters, one that succeeded first among equals. */
export const closestRuns = <Run extends ParameterRun>(
  self: ParameterRun,
  others: readonly Run[],
  limit: number,
): CloseRun<Run>[] => {
  const distance = (run: Run): string[] =>
    [...new Set([...Object.keys(self.parameters), ...Object.keys(run.parameters)])]
      .filter(
        (key) =>
          !isJobKey(key) &&
          JSON.stringify(self.parameters[key]) !== JSON.stringify(run.parameters[key]),
      )
      .sort(naturalCompare);
  const ended = (run: Run): number => (run.status === "succeeded" ? 0 : 1);
  return others
    .filter((run) => run.id !== self.id)
    .map((run) => ({ run, differs: distance(run) }))
    .sort((a, b) => a.differs.length - b.differs.length || ended(a.run) - ended(b.run))
    .slice(0, limit);
};
