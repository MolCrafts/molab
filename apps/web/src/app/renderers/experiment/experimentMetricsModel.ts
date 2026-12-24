/**
 * The experiment Metrics tab as data: a line per run for what the runs traced,
 * and each single value they recorded against the parameter they vary. Also
 * the metric the Runs table and the Overview quote. Pure.
 */

import { naturalCompare, type RunFacts } from "@/app/renderers/experiment/runFacts";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import {
  chartOf,
  groupBy,
  groupTitle,
  isCurve,
  latestFirst,
  linesOfRead,
  type MetricChart,
  type MetricGroup,
  meanLine,
} from "@/app/renderers/metrics/metricGroups";
import { type ResultOptions, type RunLine, resultChart } from "@/app/renderers/metrics/resultChart";
import { sweepColor, varyingParameters } from "@/app/renderers/metrics/runParameters";
import { runLabel } from "@/app/runs/runTitle";
import { buildTreeRowLabel, sharedSystemPrefix } from "@/lib/format";
import { type FigureSeries, markOf, type PanelLine } from "@/plugins/molplot/figure-model";
import { isSplit, type MetricAddress, metricId } from "@/plugins/molplot/metric-address";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";

const SPREAD = /_(sd|std)$/;

/** A one-point series is a scalar, not a curve: it gets no chart. */
const isTrace = (series: ScalarSeries): boolean => series.points.length > 1;

/**
 * The metrics that get a chart, in order: evaluations first, then the rest,
 * each in the order the runs first recorded it. A `<key>_sd` folds into its
 * key's spread; a training series is left out when an evaluation of the same
 * quantity exists (`train/F_RMSE` beside `eval/F_RMSE`), since the evaluation
 * is the measurement.
 */
export const panelKeys = (runs: readonly RunSeries[]): string[] => {
  const seen: string[] = [];
  for (const run of runs) {
    const curves = new Set(run.series.filter(isTrace).map((series) => series.key));
    const order = run.order ?? run.series.map((series) => series.key);
    for (const key of order) if (curves.has(key) && !seen.includes(key)) seen.push(key);
  }
  const all = new Set(seen);
  const kept = seen.filter((key) => {
    if (SPREAD.test(key) && all.has(key.replace(SPREAD, ""))) return false;
    const match = /^train\/(.+)$/.exec(key);
    return !(match && all.has(`eval/${match[1]}`));
  });
  const isEval = (key: string): boolean => /^eval\//.test(key);
  return [...kept.filter(isEval), ...kept.filter((key) => !isEval(key))];
};

/** The latest value of `key` a run logged; null when it logged none. */
export const latestValue = (run: RunSeries | undefined, key: string): number | null => {
  const series = run?.series.find((entry) => entry.key === key);
  const last = series?.points.at(-1);
  return last ? last.y : null;
};

/** Color by: "system" when it varies, else what the sweep leaves to tell apart, else each run. */
export const defaultColorBy = (facts: readonly RunFacts[]): string => {
  const runs = facts.map(({ id, run }) => ({ id, parameters: run.parameters }));
  if (varyingParameters(runs).includes("system")) return "system";
  return sweepColor(runs);
};

/** A compared run in a legend or chip: "dp5_n4 · 500k" and its job id apart. */
export const compareLabel = (fact: RunFacts, prefix: string): { label: string; jobId: string } => {
  const { label, jobId } = buildTreeRowLabel(fact.run.parameters, prefix, fact.label);
  return { label: label || runLabel(fact.run), jobId };
};

/** The prefix every compared system shares ("peo_"), dropped in chips and legends. */
export const comparePrefix = (facts: readonly RunFacts[]): string =>
  sharedSystemPrefix(facts.map((fact) => fact.system));

/** The kind most runs have: what the Metrics tab narrows to first. */
export const defaultKind = (facts: readonly RunFacts[]): string | null => {
  const counts = new Map<string, number>();
  for (const fact of facts) if (fact.kind) counts.set(fact.kind, (counts.get(fact.kind) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || naturalCompare(a[0], b[0]));
  return counts.size > 1 ? (ranked[0]?.[0] ?? null) : null;
};

export const RESULTS = "\u0000results";

export interface GroupOptions extends ResultOptions {
  /** Runs picked for comparison: evaluations carry their error bars. */
  comparing: boolean;
}

/** One run's lines of a metric: an evaluation stands for its training, repeats for their mean. */
const linesOfRun = (series: readonly FigureSeries[]): FigureSeries[] => {
  const curves = series.filter(isCurve);
  const measured = curves.filter((item) => markOf(item.key) === "errdot");
  if (measured.length > 0) return measured;
  if (curves.some((item) => isSplit(item.address.line))) return curves;
  const averaged = meanLine(curves);
  return averaged ? [averaged] : curves;
};

const curveChart = (
  address: MetricAddress,
  entries: readonly RunLine[],
  options: GroupOptions,
): MetricChart => {
  const groupOf = new Map(
    options.colors.flatMap((group) => group.runIds.map((id) => [id, group] as const)),
  );
  const lines = [...groupBy(entries, (entry) => entry.run.id).values()].flatMap((own) => {
    const run = own[0]?.run;
    const color = run && groupOf.get(run.id);
    if (!run || !color) return [];
    return linesOfRun(own.map((entry) => entry.series)).map((series): PanelLine => {
      const { spread: _spread, ...bare } = series;
      return {
        id: `${run.id}\u0000${series.id}`,
        label: run.label,
        color: color.color,
        dash: color.dash,
        // Several runs' bands on one plot hide one another.
        series: options.comparing ? series : bare,
        mark: markOf(series.key),
      };
    });
  });
  return chartOf(metricId(address), address, lines);
};

/** Results first, then a group per task, the latest task first. */
export const experimentGroups = (
  runs: readonly RunSeries[],
  options: GroupOptions,
): MetricGroup[] => {
  const entries = runs.flatMap((run) =>
    linesOfRead(run.id, run).map((series): RunLine => ({ run, series })),
  );
  const metrics = [...groupBy(entries, (entry) => metricId(entry.series.address)).values()];
  const addressOf = (own: readonly RunLine[]): MetricAddress => (own[0] as RunLine).series.address;
  const curves = metrics.filter((own) => own.some((entry) => isCurve(entry.series)));
  const results = metrics
    .filter((own) => !curves.includes(own))
    .flatMap((own) => resultChart(addressOf(own), own, options) ?? []);
  const tasks = latestFirst(groupBy(curves, (own) => addressOf(own).group));
  return [
    ...(results.length > 0
      ? [
          {
            id: RESULTS,
            title: "Results",
            note: options.x ? `by ${options.x}` : undefined,
            charts: results,
          },
        ]
      : []),
    ...tasks.map(([group, own]) => ({
      id: group,
      title: groupTitle(group),
      charts: own.map((lines) => curveChart(addressOf(lines), lines, options)),
    })),
  ];
};

/** One x range for every trace: from the first step any run wrote to the last. */
export const sharedSteps = (
  groups: readonly MetricGroup[],
): readonly [number, number] | undefined => {
  const ends = groups
    .flatMap((group) => group.charts)
    .filter((chart) => !chart.panel.x)
    .flatMap((chart) => chart.panel.lines)
    .flatMap(({ series }) => [series.points[0]?.step, series.points.at(-1)?.step])
    .filter((step): step is number => typeof step === "number");
  return ends.length > 0 ? [Math.min(...ends), Math.max(...ends)] : undefined;
};
