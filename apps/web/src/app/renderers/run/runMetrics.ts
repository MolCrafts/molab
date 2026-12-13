// ─────────────────────────────────────────────────────────────────────────────
// A run's Metrics tab as data: one Explore item per metric the attempt
// exposes. Scalars are the attempt's results (`work/results.json`, as the
// outputs payload carries them) and any metric a reader found with a single
// sample; series are the step series the contributed metric readers parsed in
// the browser. Nothing here names a metric, a file or a solver.
// ─────────────────────────────────────────────────────────────────────────────

import {
  type CompareBar,
  type ExploreFacet,
  type ExploreItem,
  type ExploreState,
  facetsOf,
} from "@/app/components/entity";
import type { ComparedRun } from "@/app/renderers/run/runCompare";
import { formatFigure } from "@/app/renderers/run/runStory";
import { formatParameter } from "@/app/runs/runTitle";
import { chartGroupOf, statusWord } from "@/app/status/vocabulary";
import type { MetricRecordSample } from "@/lib/contribution-types";
import { type FigureSeries, figureSeries, fileLabels } from "@/plugins/molplot/figure-model";
import type { SourceRead } from "@/plugins/molplot/read-metrics";
import { taskOf } from "@/plugins/molplot/scalar-series";

export type MetricKind = "scalar" | "series";

/** Where the attempt's own results come from, as the source facet names it. */
export const RESULTS_SOURCE = "results";

export interface MetricItem extends ExploreItem {
  kind: MetricKind;
  /** The metric's own name: a result key, a series key. */
  metric: string;
  /** The file it was read from, or `results`. */
  source: string;
  /** A scalar's value; null for a series. */
  value: number | string | boolean | null;
  /** A series' points; null for a scalar. */
  series: FigureSeries | null;
  unit: string | null;
  /** One of the attempt's results, so sibling runs may report the same one. */
  result: boolean;
}

/** The task reports its own denominator on a step sample; step alone has no percentage. */
export function reportedTaskProgress(records: readonly MetricRecordSample[]) {
  const byTask = new Map<string, { current: number; total: number }>();
  for (const record of records) {
    const task = taskOf(record);
    const current = record.s;
    const total = record.tags?.progress_total;
    if (
      task &&
      typeof current === "number" &&
      Number.isFinite(current) &&
      typeof total === "number" &&
      Number.isFinite(total) &&
      total > 0 &&
      current >= 0 &&
      current <= total
    ) {
      byTask.set(task, { current, total });
    }
  }
  return byTask;
}

const SHORT_TEXT = 80;

const scalarValue = (value: unknown): number | string | boolean | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    return value.length > 0 && value.length <= SHORT_TEXT ? value : null;
  }
  return null;
};

/** The one task every record of a series key names, if exactly one does. */
const taskByKey = (source: SourceRead): Map<string, string> => {
  const seen = new Map<string, Set<string>>();
  for (const record of source.records) {
    const task = taskOf(record);
    if (!task) continue;
    seen.set(record.k, (seen.get(record.k) ?? new Set<string>()).add(task));
  }
  const single = new Map<string, string>();
  for (const [key, tasks] of seen) {
    if (tasks.size === 1) single.set(key, [...tasks][0] as string);
  }
  return single;
};

/**
 * Every metric of one attempt: its scalar results first, then what the
 * readers found in its files. A reader's key with one sample is a scalar; with
 * more it is a series. A name two sources share is told apart by its source.
 */
export const metricItems = (
  results: Record<string, unknown> | null | undefined,
  sources: readonly SourceRead[],
): MetricItem[] => {
  const scalars: MetricItem[] = [];
  const series: MetricItem[] = [];
  for (const [key, raw] of Object.entries(results ?? {})) {
    const value = scalarValue(raw);
    if (value === null) continue;
    scalars.push({
      id: `result:${key}`,
      label: key,
      group: "scalar",
      facets: { kind: "scalar", source: RESULTS_SOURCE },
      kind: "scalar",
      metric: key,
      source: RESULTS_SOURCE,
      value,
      series: null,
      unit: null,
      result: true,
    });
  }
  const labels = fileLabels(sources.map((source) => source.path));
  const tasks = new Map(sources.map((source) => [source.path, taskByKey(source)]));
  for (const item of figureSeries(sources, null)) {
    const source = labels.get(item.file) ?? item.file;
    const task = tasks.get(item.file)?.get(item.key);
    const kind: MetricKind = item.points.length > 1 ? "series" : "scalar";
    (kind === "series" ? series : scalars).push({
      id: `${kind}:${item.id}`,
      label: item.key,
      group: kind,
      facets: { kind, source, ...(task ? { task } : {}) },
      kind,
      metric: item.key,
      source,
      value: kind === "scalar" ? item.latest : null,
      series: kind === "series" ? item : null,
      unit: item.unit,
      result: false,
    });
  }
  const items = [...scalars, ...series];
  const names = new Map<string, number>();
  for (const item of items) names.set(item.metric, (names.get(item.metric) ?? 0) + 1);
  return items.map((item) =>
    (names.get(item.metric) ?? 0) > 1
      ? { ...item, label: `${item.metric} · ${item.source}` }
      : item,
  );
};

const FACET_LABELS = { kind: "kind", source: "source file", task: "task" };

export const metricFacets = (items: readonly MetricItem[]): ExploreFacet[] =>
  facetsOf(items, FACET_LABELS).map((facet) => ({ ...facet, mono: true }));

/** Series ticked before the viewer chooses: enough to read, not a wall of charts. */
export const DEFAULT_SERIES = 4;

/** Every scalar ticked, and the first few series. */
export const defaultMetricState = (
  items: readonly MetricItem[],
  maxSeries = DEFAULT_SERIES,
): ExploreState => ({
  query: "",
  excluded: {},
  hidden: items
    .filter((item) => item.kind === "series")
    .slice(maxSeries)
    .map((item) => item.id),
  collapsed: [],
});

/** The value column: a scalar's value, a series' point count. */
export const metricValue = (item: MetricItem): string => {
  if (item.series) {
    const count = item.series.points.length;
    return `${count} ${count === 1 ? "point" : "points"}`;
  }
  return typeof item.value === "number" ? formatFigure(item.value) : String(item.value);
};

export interface Replicates {
  /** The one parameter these runs differ from this run in. */
  axisKey: string;
  runs: ComparedRun[];
}

const same = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

/**
 * The siblings that share every parameter value of this run but one: its
 * replicates along that parameter. When several parameters have such
 * neighbours, the one with the most wins (then the first by name).
 */
export const replicatesOf = (
  self: ComparedRun,
  siblings: readonly ComparedRun[],
): Replicates | null => {
  const byAxis = new Map<string, ComparedRun[]>();
  for (const sibling of siblings) {
    if (sibling.id === self.id) continue;
    const keys = new Set([...Object.keys(self.parameters), ...Object.keys(sibling.parameters)]);
    const differing = [...keys].filter(
      (key) => !same(self.parameters[key], sibling.parameters[key]),
    );
    if (differing.length !== 1) continue;
    const axis = differing[0] as string;
    byAxis.set(axis, [...(byAxis.get(axis) ?? []), sibling]);
  }
  const best = [...byAxis.entries()].sort(
    (left, right) => right[1].length - left[1].length || left[0].localeCompare(right[0]),
  )[0];
  return best ? { axisKey: best[0], runs: best[1] } : null;
};

/**
 * One scalar result of this run beside the same result of its replicates, as
 * bars. Null when the value is not a number, or no replicate reports it —
 * the card then shows the value alone.
 */
export const replicateBars = (
  item: MetricItem,
  self: ComparedRun,
  replicates: Replicates | null,
): CompareBar[] | null => {
  if (!item.result || typeof item.value !== "number" || !replicates) return null;
  const { axisKey, runs } = replicates;
  const others = runs.flatMap((run): CompareBar[] => {
    const value = run.results?.[item.metric];
    if (typeof value !== "number" || !Number.isFinite(value)) return [];
    const label = formatParameter(axisKey, run.parameters[axisKey]);
    return [
      {
        key: run.id,
        label,
        value,
        printed: formatFigure(value),
        status: chartGroupOf(run.status),
        tip: `${label} · ${item.metric} ${formatFigure(value)} · ${statusWord(run.status)}`,
      },
    ];
  });
  if (others.length === 0) return null;
  const label = `${formatParameter(axisKey, self.parameters[axisKey])} · this run`;
  return [
    {
      key: self.id,
      label,
      value: item.value,
      printed: formatFigure(item.value),
      status: chartGroupOf(self.status),
      tip: `${label} · ${item.metric} ${formatFigure(item.value)}`,
    },
    ...others,
  ];
};
