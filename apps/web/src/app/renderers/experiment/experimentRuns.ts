// ─────────────────────────────────────────────────────────────────────────────
// What both experiment templates read off a set of runs, derived without
// React: the parameters that vary (the axes of the sweep) and the ones every
// run shares, and each run's attempts — the latest one, and whether an earlier
// one stopped without the result. Every label comes from the runs' own
// parameter names and values.
// ─────────────────────────────────────────────────────────────────────────────

import { varyingParameterKeys } from "@/app/renderers/entityWorkbenchData";
import { formatParameterValue } from "@/app/runs/runTitle";
import { normalizeStatus, type StatusKey, statusWord } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";

/** What the derivations need of a run. */
export type AxisRun = Pick<RunSummary, "parameters">;
export type AttemptRun = Pick<RunSummary, "executionHistory">;

export interface AxisValue {
  /** The value as printed, with its unit: what a facet, a group and a cell are keyed by. */
  token: string;
  raw: unknown;
}

/** One parameter that varies across the runs, with its values in order. */
export interface ParameterAxis {
  key: string;
  numeric: boolean;
  values: AxisValue[];
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const compareRaw = (left: unknown, right: unknown): number =>
  isNumber(left) && isNumber(right)
    ? left - right
    : String(left).localeCompare(String(right), undefined, { numeric: true });

/** A run's value on an axis as printed; null when the run never set the parameter. */
export const axisToken = (run: AxisRun, key: string): string | null => {
  const parameters = run.parameters ?? {};
  return key in parameters ? formatParameterValue(key, parameters[key]) : null;
};

/**
 * The varying parameters, the one a sweep is read along first: numeric before
 * words, then the one with most values, then by name.
 */
export const varyingAxes = (runs: readonly AxisRun[]): ParameterAxis[] =>
  varyingParameterKeys(runs.map((run) => ({ parameters: run.parameters ?? {} })))
    .map((key): ParameterAxis => {
      const seen = new Map<string, unknown>();
      for (const run of runs) {
        const token = axisToken(run, key);
        if (token !== null && !seen.has(token)) seen.set(token, run.parameters?.[key]);
      }
      const values = [...seen]
        .map(([token, raw]) => ({ token, raw }))
        .sort((left, right) => compareRaw(left.raw, right.raw));
      return { key, numeric: values.every((value) => isNumber(value.raw)), values };
    })
    .sort(
      (left, right) =>
        Number(right.numeric) - Number(left.numeric) ||
        right.values.length - left.values.length ||
        left.key.localeCompare(right.key),
    );

/** The parameters every run sets to the same value. */
export const constantParameters = (runs: readonly AxisRun[]): { key: string; value: string }[] => {
  const first = runs[0];
  if (!first) return [];
  return Object.keys(first.parameters ?? {})
    .filter((key) => {
      const own = JSON.stringify(first.parameters?.[key]);
      return runs.every(
        (run) => key in (run.parameters ?? {}) && JSON.stringify(run.parameters?.[key]) === own,
      );
    })
    .sort((left, right) => left.localeCompare(right))
    .map((key) => ({ key, value: formatParameterValue(key, first.parameters?.[key]) }));
};

export const latestAttempt = (run: AttemptRun): ExecutionRecordSummary | null =>
  run.executionHistory.at(-1) ?? null;

const STOPPED: readonly StatusKey[] = ["failed", "cancelled", "interrupted"];

/** An attempt before the latest one failed, was cancelled or was interrupted. */
export const hasEarlierTrouble = (run: AttemptRun): boolean =>
  run.executionHistory
    .slice(0, -1)
    .some((attempt) => STOPPED.includes(normalizeStatus(attempt.status)));

/** "e01 cancelled, e02 succeeded": every attempt of a run with how it ended. */
export const attemptChain = (run: AttemptRun): string =>
  run.executionHistory
    .map((attempt) => `${attempt.executionId} ${statusWord(attempt.status).toLowerCase()}`)
    .join(", ");

/** The Runs view's parameter filter as it stands in the URL (`?param=alpha&value=2`). */
export interface ParameterFilter {
  /** The chosen varying parameter; null when none is chosen or it no longer varies. */
  axis: ParameterAxis | null;
  /** The chosen value of it, as printed; null is "All". */
  value: string | null;
}

/** Read `param` and `value` against the axes: a parameter that does not vary, or a value it lacks, is dropped. */
export const parameterFilterOf = (
  axes: readonly ParameterAxis[],
  param: string | null,
  value: string | null,
): ParameterFilter => {
  const axis = axes.find((candidate) => candidate.key === param) ?? null;
  const known = axis && value !== null && axis.values.some((entry) => entry.token === value);
  return { axis, value: known ? value : null };
};

/** Whether a run passes the parameter filter. */
export const matchesParameter = (run: AxisRun, filter: ParameterFilter): boolean =>
  filter.axis === null || filter.value === null || axisToken(run, filter.axis.key) === filter.value;

/** The axes with the chosen parameter first: the list is grouped by it. */
export const axesLedBy = (
  axes: readonly ParameterAxis[],
  lead: ParameterAxis | null,
): ParameterAxis[] => (lead ? [lead, ...axes.filter((axis) => axis !== lead)] : [...axes]);
