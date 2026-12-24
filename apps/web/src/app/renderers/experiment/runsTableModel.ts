/**
 * The Runs table as data: its columns, what a group row says about its runs,
 * the parameter it groups by, and the rows of a comparison. Pure.
 */

import { latestValue } from "@/app/renderers/experiment/experimentMetricsModel";
import {
  isJobKey,
  parameterKeys,
  parameterRuns,
  parameterText,
} from "@/app/renderers/experiment/experimentParamsModel";
import type { MetricColumn } from "@/app/renderers/experiment/metricColumns";
import { naturalCompare, type RunFacts } from "@/app/renderers/experiment/runFacts";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import { groupingParameters, medianSeconds } from "@/app/renderers/overview/scopeOverview";
import { formatParameter, runLabel, titleOf } from "@/app/runs/runTitle";
import type { RunSummary } from "@/app/types";
import { formatDateTime, formatDuration, formatValue, parseInstant } from "@/lib/format";

export interface RunColumn {
  id: string;
  label: string;
  numeric: boolean;
  /** Shown until the person chooses otherwise. */
  shown: boolean;
  value: (fact: RunFacts) => number | string | null;
  text: (fact: RunFacts) => string;
  /** What a group row says in this column. */
  summary?: (facts: readonly RunFacts[]) => string;
}

/** More result columns than this need a choice, not a wider table. */
const MAX_RESULT_COLUMNS = 4;
/** Up to this many runs read as one list; more are grouped until the person says otherwise. */
const MAX_FLAT_RUNS = 20;

export const startedAt = (fact: RunFacts): number | null =>
  parseInstant(fact.run.executionHistory[0]?.startedAt);

const rangeText = (values: readonly number[]): string => {
  if (values.length === 0) return "";
  const low = formatValue(Math.min(...values));
  const high = formatValue(Math.max(...values));
  return low === high ? low : `${low} – ${high}`;
};

const metricColumn = (
  { key, title, result }: MetricColumn,
  index: number,
  series: ReadonlyMap<string, RunSeries>,
  read: ReadonlySet<string>,
): RunColumn => {
  const value = (fact: RunFacts): number | null => latestValue(series.get(fact.id), key);
  return {
    id: `metric:${key}`,
    label: title,
    numeric: true,
    shown: result && index < MAX_RESULT_COLUMNS,
    value,
    text: (fact) => (read.has(fact.id) ? formatValue(value(fact)) : "–"),
    // The range of a group whose runs were not all read would be a guess.
    summary: (facts) =>
      facts.every((fact) => read.has(fact.id))
        ? rangeText(facts.flatMap((fact) => value(fact) ?? []))
        : "",
  };
};

const parameterColumn = (key: string): RunColumn => {
  const text = (fact: RunFacts): string => parameterText(fact.run.parameters?.[key]);
  return {
    id: `param:${key}`,
    label: key,
    numeric: false,
    shown: false,
    value: (fact) => {
      const value = fact.run.parameters?.[key];
      return typeof value === "number" ? value : text(fact) || null;
    },
    text,
  };
};

export const runColumns = (
  facts: readonly RunFacts[],
  metrics: readonly MetricColumn[],
  series: ReadonlyMap<string, RunSeries>,
  read: ReadonlySet<string>,
): RunColumn[] => {
  const results = metrics.filter((metric) => metric.result);
  const curves = metrics.filter((metric) => !metric.result);
  const parameters = [...new Set(facts.flatMap((fact) => Object.keys(fact.run.parameters ?? {})))]
    .filter((key) => !isJobKey(key))
    .sort();
  return [
    {
      id: "job",
      label: "Job",
      numeric: false,
      shown: facts.some((fact) => fact.jobId),
      value: (fact) => fact.jobId || null,
      text: (fact) => fact.jobId,
    },
    {
      id: "attempts",
      label: "Attempts",
      numeric: true,
      shown: facts.some((fact) => fact.attempts > 1),
      value: (fact) => fact.attempts,
      text: (fact) => String(fact.attempts),
    },
    {
      id: "duration",
      label: "Duration",
      numeric: true,
      shown: true,
      value: (fact) => fact.seconds,
      text: (fact) => formatDuration(fact.seconds),
      summary: (members) => {
        const median = medianSeconds(members);
        return median === null ? "" : `median ${formatDuration(median)}`;
      },
    },
    ...[...results, ...curves].map((metric, index) => metricColumn(metric, index, series, read)),
    ...parameters.map(parameterColumn),
    {
      id: "started",
      label: "Started",
      numeric: true,
      shown: true,
      value: startedAt,
      text: (fact) => formatDateTime(startedAt(fact)),
      summary: (members) => {
        const starts = members.flatMap((fact) => startedAt(fact) ?? []);
        return starts.length > 0 ? formatDateTime(Math.min(...starts)) : "";
      },
    },
    {
      id: "finished",
      label: "Finished",
      numeric: true,
      shown: false,
      value: (fact) => (fact.run.finishedAt ? fact.finished : null),
      text: (fact) => formatDateTime(fact.run.finishedAt),
    },
  ];
};

/** Parameters that are not the same on every run (or not set on some), job ids left out. */
export const differingKeys = (facts: readonly RunFacts[]): string[] =>
  [...new Set(facts.flatMap((fact) => Object.keys(fact.run.parameters ?? {})))]
    .filter(
      (key) =>
        !isJobKey(key) &&
        new Set(facts.map((fact) => JSON.stringify(fact.run.parameters?.[key]))).size > 1,
    )
    .sort(naturalCompare);

/** With many runs over several parameters: the one with the fewest values. Null keeps one list. */
export const defaultGroup = (facts: readonly RunFacts[]): string | null => {
  if (facts.length <= MAX_FLAT_RUNS || differingKeys(facts).length < 2) return null;
  return (
    [...groupingParameters(facts)].sort((a, b) => a.values.length - b.values.length)[0]?.key ?? null
  );
};

/** The runs by one parameter's value, in reading order; runs that never set it come last. */
export const groupRuns = (
  facts: readonly RunFacts[],
  key: string,
): { title: string; facts: RunFacts[] }[] => {
  const entry = parameterKeys(parameterRuns(facts)).find((candidate) => candidate.key === key);
  const members = (runs: readonly { id: string }[]): RunFacts[] => {
    const ids = new Set(runs.map((run) => run.id));
    return facts.filter((fact) => ids.has(fact.id));
  };
  const setOn = new Set(entry?.runs.map((run) => run.id));
  const unset = facts.filter((fact) => !setOn.has(fact.id));
  return [
    ...(entry?.values ?? []).map(({ text, runs }) => ({
      title: `${key} ${text}`,
      facts: members(runs),
    })),
    ...(unset.length > 0 ? [{ title: `${key} not set`, facts: unset }] : []),
  ];
};

/** A run's name in the table: what sets it apart from the runs of its own group. */
export const runNames = (
  runs: readonly RunSummary[],
  facts: readonly RunFacts[],
  group: string | null,
): ReadonlyMap<string, string> => {
  const keys = differingKeys(facts).filter((key) => key !== group);
  return new Map(
    runs.map((run) => [
      run.id,
      group && keys.some((key) => key in (run.parameters ?? {}))
        ? titleOf(run, keys)
        : runLabel(run),
    ]),
  );
};

export interface CompareRow {
  label: string;
  values: string[];
}

/** The parameters and results that are not the same in every compared run. */
export const compareRows = (
  facts: readonly RunFacts[],
  /** The table's visible columns. */
  columns: readonly RunColumn[],
): { parameters: CompareRow[]; results: CompareRow[] } => {
  const differing = (rows: readonly CompareRow[]): CompareRow[] =>
    rows.filter((row) => new Set(row.values).size > 1);
  return {
    parameters: differing(
      differingKeys(facts).map((key) => ({
        label: key,
        values: facts.map((fact) => parameterText(fact.run.parameters?.[key])),
      })),
    ),
    results: differing(
      columns
        .filter((column) => column.id === "duration" || column.id.startsWith("metric:"))
        .map((column) => ({ label: column.label, values: facts.map(column.text) })),
    ),
  };
};

/** "density 0.55": a compared run in a chart's legend and tooltip. */
export const compareName = (fact: RunFacts, facts: readonly RunFacts[]): string => {
  const keys = differingKeys(facts).filter((key) => key in (fact.run.parameters ?? {}));
  return keys.length > 0
    ? keys.map((key) => formatParameter(key, fact.run.parameters[key])).join(" · ")
    : fact.label;
};
