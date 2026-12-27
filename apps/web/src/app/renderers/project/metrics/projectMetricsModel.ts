/**
 * The project Metrics tab as data: what each experiment's runs ended at, one
 * chart per experiment and metric, against the parameter that experiment
 * sweeps. Pure: no React, no network.
 */

import {
  groupBy,
  groupTitle,
  isCurve,
  latestFirst,
  linesOfRead,
  type MetricChart,
  type MetricGroup,
  type SeriesRead,
} from "@/app/renderers/metrics/metricGroups";
import { type RunLine, resultChart } from "@/app/renderers/metrics/resultChart";
import {
  colorGroups,
  type ParameterRun,
  resultAxis,
  sweepColor,
} from "@/app/renderers/metrics/runParameters";
import type { WorkspaceExecutionRow, WorkspaceRunRow } from "@/app/runs/types";
import { normalizeStatus } from "@/app/status/vocabulary";
import type { ChartMode } from "@/lib/chart-tokens";
import { metricId } from "@/plugins/molplot/metric-address";

/** A run as the tab uses it: its row and the attempt whose files it reads. */
export interface MetricsRun extends ParameterRun {
  run: WorkspaceRunRow;
  attempt: WorkspaceExecutionRow;
}

/** The attempt that speaks for a run: the latest that succeeded, else the latest. */
const speakingAttempt = (run: WorkspaceRunRow): WorkspaceExecutionRow | undefined => {
  const newest = [...run.executions].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  return newest.find((item) => normalizeStatus(item.status) === "succeeded") ?? newest[0];
};

/** Runs with an attempt to read. */
export const metricsRunsOf = (rows: readonly WorkspaceRunRow[]): MetricsRun[] =>
  rows.flatMap((run) => {
    const attempt = speakingAttempt(run);
    return attempt ? [{ id: run.id, parameters: run.parameters, run, attempt }] : [];
  });

/** At most `max` runs, the experiments taking turns so none is left out. */
export const shareAmongExperiments = (runs: readonly MetricsRun[], max: number): MetricsRun[] => {
  const experiments = [...groupBy(runs, (item) => item.run.experimentId).values()];
  const longest = Math.max(0, ...experiments.map((items) => items.length));
  return Array.from({ length: longest }, (_, round) =>
    experiments.flatMap((items) => items.slice(round, round + 1)),
  )
    .flat()
    .slice(0, max);
};

export type ProjectGrouping = "metric" | "experiment";

interface ExperimentChart {
  experiment: string;
  group: string;
  chart: MetricChart;
}

/** Every metric of one experiment as a chart of its runs' latest values. */
const experimentCharts = (
  runs: readonly MetricsRun[],
  reads: ReadonlyMap<string, SeriesRead>,
  mode: ChartMode,
): ExperimentChart[] => {
  const colorBy = sweepColor(runs);
  const x = resultAxis(runs, colorBy);
  const colors = colorGroups(runs, colorBy, mode);
  const parameters = new Map(runs.map((item) => [item.id, item.parameters]));
  const entries = runs.flatMap((item) => {
    const read = reads.get(item.id);
    if (!read) return [];
    return linesOfRead(item.id, read).map(
      (series): RunLine => ({ run: { id: item.id, label: item.run.name }, series }),
    );
  });
  const experiment = runs[0]?.run;
  if (!experiment) return [];
  // What a run reports once is its result; the ends of its curves follow, latest task first.
  const [curves, results] = [true, false].map((curve) =>
    entries.filter((entry) => isCurve(entry.series) === curve),
  ) as [RunLine[], RunLine[]];
  const ends = latestFirst(groupBy(curves, (entry) => entry.series.address.group));
  const ordered = [...results, ...ends.flatMap(([, own]) => own)];
  return [...groupBy(ordered, (entry) => metricId(entry.series.address)).values()].flatMap(
    (own) => {
      const address = (own[0] as RunLine).series.address;
      const chart = resultChart(address, own, {
        colors,
        colorBy,
        x,
        parametersOf: (id) => parameters.get(id),
      });
      return chart
        ? [
            {
              experiment: experiment.experimentName,
              group: address.group,
              chart: { ...chart, id: `${experiment.experimentId}:${chart.id}` },
            },
          ]
        : [];
    },
  );
};

const yExtent = (charts: readonly MetricChart[]): readonly [number, number] | undefined => {
  const ys = charts
    .flatMap((chart) => chart.panel.lines)
    .flatMap(({ series }) => {
      const spread = new Map((series.spread ?? []).map((point) => [point.step, point.y]));
      return series.points.flatMap((point) => {
        const sd = spread.get(point.step) ?? 0;
        return [point.y - sd, point.y + sd];
      });
    });
  return ys.length > 0 ? [Math.min(...ys), Math.max(...ys)] : undefined;
};

/** Charts of one metric on one y range. */
const onSharedY = (charts: readonly ExperimentChart[]): ExperimentChart[] => {
  const ranges = new Map(
    [...groupBy(charts, (item) => item.chart.metric)].map(([metric, own]) => [
      metric,
      yExtent(own.map((item) => item.chart)),
    ]),
  );
  return charts.map((item) => {
    const y = ranges.get(item.chart.metric);
    return y ? { ...item, chart: { ...item.chart, axes: { y } } } : item;
  });
};

/** A group per metric with a chart per experiment, or the other way round. */
export const projectGroups = (
  runs: readonly MetricsRun[],
  reads: ReadonlyMap<string, SeriesRead>,
  options: { by: ProjectGrouping; sharedY: boolean; mode: ChartMode },
): MetricGroup[] => {
  const own = [...groupBy(runs, (item) => item.run.experimentId).values()].flatMap((items) =>
    experimentCharts(items, reads, options.mode),
  );
  const charts = options.sharedY ? onSharedY(own) : own;
  if (options.by === "experiment")
    return [...groupBy(charts, (item) => item.experiment)].map(([experiment, items]) => ({
      id: experiment,
      title: experiment,
      charts: items.map((item) => ({ ...item.chart, title: item.chart.metric })),
    }));
  return [...groupBy(charts, (item) => item.chart.metric)].map(([metric, items]) => {
    const [first] = items as [ExperimentChart, ...ExperimentChart[]];
    return {
      id: metric,
      title: first.chart.title,
      note: first.group ? groupTitle(first.group) : undefined,
      charts: items.map((item) => ({ ...item.chart, title: item.experiment })),
    };
  });
};
