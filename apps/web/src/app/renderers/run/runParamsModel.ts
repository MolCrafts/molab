/**
 * A run's Parameters tab, as data: its parameters in reading order (kind, what
 * it is about, the rest, its job ids last), which of them vary across the runs
 * of the same kind in its experiment and the set of values they take there,
 * what the experiment declares each one means, and the nearest sibling with
 * what differs from it. Pure.
 */

import type { ComparedRun } from "@/app/renderers/run/runCompare";
import { baselineOf } from "@/app/renderers/run/runCompare";
import { formatParameterValue } from "@/app/runs/runTitle";
import { JOB_KEYS, SUBJECT_KEYS } from "@/lib/format";

export interface ParamRow {
  key: string;
  /** As printed: "500 000", "peo_dp25_n4". */
  value: string;
  /** The value as stored, for copying. */
  raw: string;
  /** It takes more than one value among the runs of this kind. */
  varies: boolean;
  /** The values it takes there, in natural order, as printed. */
  values: string[];
  /** What the experiment declares the parameter means. */
  description: string | null;
  /** A scheduler job id: identity, printed in monospace with a copy button. */
  identifier: boolean;
}

export interface ParamTable {
  rows: ParamRow[];
  /** The sibling with the fewest differing parameters, if there is one. */
  baseline: ComparedRun | null;
  /** What differs from it, in words: ["the job id"], ["min_step", "window"]. */
  differs: string[];
}

const isJobKey = (key: string): boolean => (JOB_KEYS as readonly string[]).includes(key);
const isSubjectKey = (key: string): boolean =>
  (SUBJECT_KEYS as readonly string[]).includes(key) || key === "models" || key === "model";

const rank = (key: string): number =>
  key === "kind" ? 0 : isSubjectKey(key) ? 1 : isJobKey(key) ? 3 : 2;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const naturally = (a: unknown, b: unknown): number =>
  typeof a === "number" && typeof b === "number"
    ? a - b
    : String(a).localeCompare(String(b), "en", { numeric: true });

const descriptionOf = (space: Readonly<Record<string, unknown>>, key: string): string | null => {
  const entry = space[key];
  const text =
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? (entry as { description?: unknown }).description
      : null;
  return typeof text === "string" && text.trim() ? text.trim() : null;
};

export const parameterTable = (
  run: {
    id: string;
    title?: string;
    name: string;
    parameters: Record<string, unknown>;
    status: string;
  },
  siblings: readonly ComparedRun[],
  parameterSpace: Readonly<Record<string, unknown>>,
): ParamTable => {
  const params = run.parameters ?? {};
  // A kind is its own sweep: the values a train-monitor's window takes say nothing of teacher-md.
  const scope = siblings.filter(
    (sibling) =>
      sibling.id !== run.id &&
      (params.kind === undefined || same(sibling.parameters.kind, params.kind)),
  );
  const self: ComparedRun = {
    id: run.id,
    title: run.title ?? run.name,
    parameters: params,
    status: run.status,
  };
  const keys = Object.keys(params)
    .map((key, index) => ({ key, index }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.index - b.index)
    .map(({ key }) => key);
  const rows = keys.map((key): ParamRow => {
    const value = params[key];
    const identifier = isJobKey(key);
    const taken = [value, ...scope.map((sibling) => sibling.parameters[key])].filter(
      (item) => item !== undefined,
    );
    const distinct = taken.filter(
      (item, index) => taken.findIndex((other) => same(other, item)) === index,
    );
    const varies = !identifier && key !== "kind" && distinct.length > 1;
    return {
      key,
      value: formatParameterValue(key, value),
      raw: typeof value === "string" ? value : JSON.stringify(value),
      varies,
      values: varies
        ? [...distinct].sort(naturally).map((item) => formatParameterValue(key, item))
        : [],
      description: descriptionOf(parameterSpace, key),
      identifier,
    };
  });
  const baseline = scope.length > 0 ? baselineOf(self, scope) : null;
  const differing = baseline
    ? [...new Set([...Object.keys(params), ...Object.keys(baseline.parameters)])].filter(
        (key) => !same(params[key], baseline.parameters[key]),
      )
    : [];
  const differs = [
    ...differing.filter((key) => !isJobKey(key)),
    ...(differing.some(isJobKey) ? ["the job id"] : []),
  ];
  return { rows, baseline, differs };
};
