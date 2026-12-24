/**
 * The Metrics tabs as data: groups of equal charts, each a molplot panel. A
 * run draws its own series, an experiment a line per run and its results
 * against a parameter, a project its experiments' values. Pure.
 */

import {
  addressedSeries,
  compareLines,
  type FigureSeries,
  foldSpreads,
  markOf,
  type PanelLine,
  type PanelModel,
} from "@/plugins/molplot/figure-model";
import { type MetricAddress, metricId } from "@/plugins/molplot/metric-address";
import type { PanelAxes } from "@/plugins/molplot/panel-options";
import type { ScalarPoint, ScalarSeries } from "@/plugins/molplot/scalar-series";
import { PALETTE } from "@/plugins/molplot/scalar-series";

export interface MetricChart {
  /** Unique on the page. */
  id: string;
  /** The metric's name across runs and pages; what a pin stores. */
  metric: string;
  title: string;
  panel: PanelModel;
  axes?: PanelAxes;
}

export interface MetricGroup {
  id: string;
  title: string;
  note?: string;
  charts: MetricChart[];
}

/** One read's series, in the order it first wrote them. */
export interface SeriesRead {
  series: readonly ScalarSeries[];
  order?: readonly string[];
  units?: ReadonlyMap<string, string>;
}

const NO_UNITS: ReadonlyMap<string, string> = new Map();

/** The series of one source as chart lines: addressed, spreads folded, in written order. */
export const linesOfRead = (source: string, read: SeriesRead): FigureSeries[] => {
  const at = new Map((read.order ?? []).map((key, index) => [key, index]));
  const last = at.size;
  const written = [...read.series].sort(
    (a, b) => (at.get(a.key) ?? last) - (at.get(b.key) ?? last),
  );
  return foldSpreads(addressedSeries(source, written, read.units ?? NO_UNITS));
};

/** Items by key, in first-seen order. */
export const groupBy = <T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
};

export const isCurve = (series: FigureSeries): boolean => series.points.length > 1;

const sharedUnit = (series: readonly FigureSeries[]): string | null => {
  const units = new Set(series.map((item) => item.unit));
  return units.size === 1 ? (series[0]?.unit ?? null) : null;
};

export const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** Sample standard deviation; null for one value. */
export const deviation = (values: readonly number[]): number | null => {
  if (values.length < 2) return null;
  const centre = mean(values);
  return Math.sqrt(
    values.reduce((sum, value) => sum + (value - centre) ** 2, 0) / (values.length - 1),
  );
};

export const chartOf = (
  id: string,
  address: Pick<MetricAddress, "group" | "quantity">,
  lines: PanelLine[],
  x?: string,
): MetricChart => {
  const unit = sharedUnit(lines.map((line) => line.series));
  const metric = metricId(address);
  return {
    id,
    metric,
    title: address.quantity,
    panel: {
      id,
      title: address.quantity,
      unit,
      note: null,
      normalised: false,
      lines,
      ...(x ? { x } : {}),
    },
  };
};

export const groupTitle = (group: string): string => group || "Metrics";

/** Groups as they read: what no task wrote, then the last task to start, back to the first. */
export const latestFirst = <T>(groups: ReadonlyMap<string, T>): [string, T][] => {
  const all = [...groups];
  return [
    ...all.filter(([group]) => group === ""),
    ...all.filter(([group]) => group !== "").reverse(),
  ];
};

// ── One run ────────────────────────────────────────────────────────────────

/** What one attempt recorded, newest attempt first. */
export interface AttemptLines {
  executionId: string;
  series: readonly FigureSeries[];
}

/** A palette colour per line name of the run, so replica_2 is one colour in every chart. */
export const lineColors = (series: readonly FigureSeries[]): ReadonlyMap<string, string> => {
  const names = [...new Set(series.flatMap((item) => item.address.line ?? []))].sort(compareLines);
  return new Map(names.map((name, index) => [name, PALETTE[index % PALETTE.length] as string]));
};

/**
 * A run's groups: its tasks, newest first, after what no task wrote. A resumed
 * attempt records only the tasks it ran; the others are read from the attempt
 * it continued, and `from` names it. A single value beside curves is a summary,
 * not a trace, and is left out.
 */
export const runGroups = (
  attempts: readonly AttemptLines[],
): (MetricGroup & { from: string | null })[] => {
  const all = attempts.flatMap((attempt) => attempt.series);
  const colors = lineColors(all);
  const curvesOnly = all.some(isCurve);
  const files = new Set(attempts[0]?.series.map((item) => item.file));
  const seen = new Set<string>();
  const groups = attempts.flatMap((attempt, index) => {
    const own = groupBy(attempt.series, (item) => item.address.group);
    const fresh = latestFirst(own).filter(([group]) => !seen.has(group));
    for (const [group] of fresh) seen.add(group);
    return fresh.map(([group, items]) => ({
      id: group,
      title: groupTitle(group),
      from: index === 0 ? null : attempt.executionId,
      charts: [...groupBy(items, (item) => metricId(item.address))].flatMap(([id, series]) => {
        if (curvesOnly && !series.some(isCurve)) return [];
        const [first] = series;
        if (!first) return [];
        const lines = [...series]
          .sort((a, b) => compareLines(a.address.line, b.address.line))
          .map(
            (item): PanelLine => ({
              id: item.id,
              label: [
                item.address.line ?? item.address.quantity,
                files.size > 1 && series.some((other) => other.file !== item.file)
                  ? item.file
                  : null,
              ]
                .filter(Boolean)
                .join(" · "),
              color: colors.get(item.address.line ?? "") ?? (PALETTE[0] as string),
              dash: Math.max(0, [...files].indexOf(item.file)),
              series: item,
              mark: markOf(item.key),
            }),
          );
        return [chartOf(`${group}:${id}`, first.address, lines)];
      }),
    }));
  });
  return groups.filter((group) => group.charts.length > 0);
};

// ── Values against a parameter ─────────────────────────────────────────────

/** One run's value of a metric, at its place on the x axis. */
export interface ResultValue {
  x: number;
  y: number;
}

/** Repeats at one x become their mean with ± sd; points in x order. */
export const resultSeries = (
  id: string,
  address: MetricAddress,
  unit: string | null,
  values: readonly ResultValue[],
): FigureSeries => {
  const at = [...groupBy(values, (value) => String(value.x))]
    .map(([x, repeats]) => ({ x: Number(x), ys: repeats.map((value) => value.y) }))
    .sort((a, b) => a.x - b.x);
  const point = (x: number, y: number): ScalarPoint => ({ step: x, wall: x, y });
  const spread = at.flatMap(({ x, ys }) => {
    const sd = deviation(ys);
    return sd === null ? [] : [point(x, sd)];
  });
  return {
    id,
    file: id,
    key: metricId(address),
    address,
    unit,
    points: at.map(({ x, ys }) => point(x, mean(ys))),
    latest: at.length > 0 ? mean(at.at(-1)?.ys ?? []) : Number.NaN,
    timed: false,
    replayedFrom: [],
    ...(spread.length > 0 ? { spread } : {}),
  };
};

/**
 * Several lines of one run as their mean, when they were written at the same
 * steps; null when they were not, and each must be drawn.
 */
export const meanLine = (series: readonly FigureSeries[]): FigureSeries | null => {
  const [first, ...rest] = series;
  if (!first) return null;
  if (rest.length === 0) return first;
  const aligned = rest.every(
    (item) =>
      item.points.length === first.points.length &&
      item.points.every((point, index) => point.step === first.points[index]?.step),
  );
  if (!aligned) return null;
  const points = first.points.map((point, index) => ({
    ...point,
    y: mean(series.map((item) => item.points[index]?.y ?? point.y)),
  }));
  const { spread: _spread, ...base } = first;
  return {
    ...base,
    points,
    latest: points.at(-1)?.y ?? first.latest,
    address: { ...first.address, line: null },
  };
};

// ── Finding ────────────────────────────────────────────────────────────────

/** The groups whose charts (or name) hold the text. */
export const findCharts = <G extends MetricGroup>(groups: readonly G[], text: string): G[] => {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return [...groups];
  return groups
    .map((group) => ({
      ...group,
      charts: group.charts.filter((chart) =>
        `${group.title}/${chart.title} ${chart.metric}`.toLowerCase().includes(wanted),
      ),
    }))
    .filter((group) => group.charts.length > 0);
};
