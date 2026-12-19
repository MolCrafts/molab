// ─────────────────────────────────────────────────────────────────────────────
// The experiment Metrics tab as data, derived without React: which metrics get
// a chart, which parameter colours the lines, one line per run in its group's
// colour, the legend (in the plot, top-right), and — when comparing — which
// parameters differ between the compared runs. The panels are the run Metrics
// view's own `PanelModel`s, so both views draw through one pipeline.
// ─────────────────────────────────────────────────────────────────────────────

import { naturalCompare, type RunFacts } from "@/app/renderers/experiment/runFacts";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import {
  CHART_CATEGORY_PALETTE,
  CHART_NEUTRAL,
  type ChartMode,
  categoryColor,
  temperatureColor,
} from "@/lib/chart-tokens";
import { buildTreeRowLabel, formatStepShort, sharedSystemPrefix } from "@/lib/format";
import { yRange } from "@/plugins/molplot/axis-range";
import {
  type FigureSeries,
  markOf,
  type PanelLine,
  type PanelModel,
} from "@/plugins/molplot/figure-model";
import { DASH_PATTERNS } from "@/plugins/molplot/panel-data";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";

const SPREAD = /_(sd|std)$/;

/** A one-point series is a scalar, not a curve: it gets no chart. */
const isCurve = (series: ScalarSeries): boolean => series.points.length > 1;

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
    const curves = new Set(run.series.filter(isCurve).map((series) => series.key));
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

const valueText = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    return Number.isInteger(value) && Math.abs(value) >= 1000
      ? formatStepShort(value)
      : String(value);
  }
  if (typeof value === "string") return value;
  return JSON.stringify(value);
};

/** Parameters whose value is not the same on every run (set on at least one). */
export const varyingKeys = (facts: readonly RunFacts[]): string[] => {
  const keys = new Set(facts.flatMap((fact) => Object.keys(fact.run.parameters ?? {})));
  return [...keys]
    .filter((key) => new Set(facts.map((fact) => valueText(fact.run.parameters?.[key]))).size > 1)
    .sort(naturalCompare);
};

/** Color by: "system" when it varies, else the first varying parameter, else each run. */
export const defaultColorBy = (facts: readonly RunFacts[]): string => {
  const varying = varyingKeys(facts);
  return varying.includes("system") ? "system" : (varying[0] ?? "run");
};

const TEMPERATURE_KEYS = /^(t|temp|temperature)(_k)?$/i;

export interface ColorGroup {
  value: string;
  color: string;
  /**
   * Line style: 0 (solid) for the first round of palette colours, then long
   * and short dashes. More groups than colours (7 values of dp, 30 runs) still
   * draw no two groups alike.
   */
  dash: number;
  runIds: string[];
}

/**
 * One group per value of `colorBy`, in reading order (dp5 before dp25), each
 * a palette colour; a temperature takes the temperature ramp. "run" makes a
 * group of every run. A run that lacks the parameter is grouped as "not set".
 */
export const colorGroups = (
  facts: readonly RunFacts[],
  colorBy: string,
  mode: ChartMode,
): ColorGroup[] => {
  const groups = new Map<string, string[]>();
  for (const fact of facts) {
    const value =
      colorBy === "run" ? fact.id : (valueText(fact.run.parameters?.[colorBy]) ?? "not set");
    groups.set(value, [...(groups.get(value) ?? []), fact.id]);
  }
  const values = [...groups.keys()].sort(naturalCompare);
  return values.map((value, index) => {
    const kelvin = Number(
      facts.find((fact) => groups.get(value)?.includes(fact.id))?.run.parameters?.[colorBy],
    );
    const ramp = TEMPERATURE_KEYS.test(colorBy) && Number.isFinite(kelvin);
    return {
      value,
      color: ramp ? temperatureColor(kelvin, mode) : categoryColor(index, mode),
      dash: ramp
        ? 0
        : Math.floor(index / CHART_CATEGORY_PALETTE[mode].length) % DASH_PATTERNS.length,
      runIds: groups.get(value) ?? [],
    };
  });
};

/**
 * The ids of at most `max` runs to draw, every group represented: groups take
 * turns, in their own order, until the budget is spent. Taking the first `max`
 * in list order could leave a whole value of the colour parameter (dp 50 of
 * 39 cooling runs) off the chart without a word.
 */
export const spreadAcrossGroups = (groups: readonly ColorGroup[], max: number): string[] => {
  const total = groups.reduce((sum, group) => sum + group.runIds.length, 0);
  if (total <= max) return groups.flatMap((group) => group.runIds);
  const picked: string[] = [];
  for (let round = 0; picked.length < max; round += 1) {
    let any = false;
    for (const group of groups) {
      const id = group.runIds[round];
      if (id === undefined) continue;
      any = true;
      picked.push(id);
      if (picked.length === max) break;
    }
    if (!any) break;
  }
  return picked;
};

/** A compared run in a legend or chip: "dp5_n4 · 500k" and its job id apart. */
export const compareLabel = (fact: RunFacts, prefix: string): { label: string; jobId: string } => {
  const { label, jobId } = buildTreeRowLabel(fact.run.parameters, prefix, fact.label);
  return { label: label || fact.label, jobId };
};

/** The prefix every compared system shares ("peo_"), dropped in chips and legends. */
export const comparePrefix = (facts: readonly RunFacts[]): string =>
  sharedSystemPrefix(facts.map((fact) => fact.system));

export interface MetricLegendItem {
  id: string;
  label: string;
  color: string;
  mark: "line" | "band" | "errdot";
  dash: number;
}

export interface MetricPanel {
  panel: PanelModel;
  legend: MetricLegendItem[];
}

const figureSeries = (
  run: RunSeries,
  series: ScalarSeries,
  spread: ScalarSeries | undefined,
): FigureSeries => ({
  id: `${run.id}\u0000${series.key}`,
  file: run.id,
  key: series.key,
  unit: run.units?.get(series.key) ?? null,
  points: series.points,
  latest: series.latest,
  timed: series.timed ?? false,
  replayedFrom: series.replayedFrom ?? [],
  ...(spread ? { spread: spread.points } : {}),
});

/** The ink of the "eval ± sd" swatch: neutral, since every run's dots carry it. */
const SPREAD_SWATCH = CHART_NEUTRAL;

/**
 * One panel per metric key, one line per run in its group's colour.
 *
 * Plain Metrics: the legend names each group by its value ("peo_dp5_n4") and the
 * evaluations are dots without error bars, so several runs stay legible.
 * Comparing: the legend names each run ("dp5_n4 · 500k 6852172"), the
 * evaluations carry their ± sd, and one "eval ± sd" entry says so.
 */
export const metricPanels = (
  runs: readonly RunSeries[],
  facts: readonly RunFacts[],
  groups: readonly ColorGroup[],
  options: { comparing: boolean; colorBy: string; mode: ChartMode },
): MetricPanel[] => {
  const factOf = new Map(facts.map((fact) => [fact.id, fact]));
  const groupOf = new Map(groups.flatMap((group) => group.runIds.map((id) => [id, group])));
  const prefix = comparePrefix(facts);
  const groupLabel = (group: ColorGroup): string =>
    options.colorBy === "run"
      ? (() => {
          const fact = factOf.get(group.value);
          if (!fact) return group.value;
          const { label, jobId } = compareLabel(fact, prefix);
          return jobId ? `${label} ${jobId}` : label;
        })()
      : // The value alone (frame 208:3247): the toolbar already counts the runs.
        group.value;
  return panelKeys(runs).map((key) => {
    const lines: PanelLine[] = [];
    for (const run of runs) {
      const series = run.series.find((entry) => entry.key === key);
      const fact = factOf.get(run.id);
      const group = groupOf.get(run.id);
      if (!series || !fact || !group) continue;
      const spread = options.comparing
        ? run.series.find((entry) => entry.key === `${key}_sd`)
        : undefined;
      const runName = (() => {
        const { label, jobId } = compareLabel(fact, prefix);
        return jobId ? `${label} ${jobId}` : label;
      })();
      lines.push({
        id: run.id,
        label: options.comparing ? runName : groupLabel(group),
        color: group.color,
        dash: group.dash,
        series: figureSeries(run, series, spread),
        mark: markOf(key),
      });
    }
    const units = [...new Set(lines.map((line) => line.series.unit))];
    const panel: PanelModel = {
      id: key,
      title: key,
      unit: units.length === 1 ? (units[0] ?? null) : null,
      note: null,
      normalised: false,
      lines,
    };
    // One entry per label: a group of runs is one colour and one name.
    const legend: MetricLegendItem[] = [];
    // In the groups' order (natural: 10 before 15 before 100), whatever order the runs
    // came in. Ranked by group, not colour: colours repeat once groups outnumber them.
    const rank = new Map(groups.map((group, index) => [group, index]));
    const rankOf = (line: PanelLine) => rank.get(groupOf.get(line.id) as ColorGroup) ?? 0;
    const ordered = options.comparing ? lines : [...lines].sort((a, b) => rankOf(a) - rankOf(b));
    for (const line of ordered) {
      if (legend.some((item) => item.label === line.label)) continue;
      legend.push({
        id: line.id,
        label: line.label,
        color: line.color,
        mark: "line",
        dash: line.dash,
      });
    }
    if (options.comparing && lines.some((line) => (line.series.spread?.length ?? 0) > 0)) {
      legend.push({
        id: "spread",
        label: `${/^eval\//.test(key) ? "eval" : "train"} ± sd`,
        color: SPREAD_SWATCH[options.mode],
        mark: /^eval\//.test(key) ? "errdot" : "band",
        dash: 0,
      });
    }
    return { panel, legend };
  });
};

export interface ParameterDiff {
  differ: string[];
  same: string[];
}

/**
 * Of the compared runs' parameters: which differ, and which every run shares.
 * The colouring parameter leads, a job id (an identifier) comes last.
 */
export const parameterDiff = (facts: readonly RunFacts[], colorBy?: string): ParameterDiff => {
  const keys: string[] = [];
  for (const fact of facts) {
    for (const key of Object.keys(fact.run.parameters ?? {}))
      if (!keys.includes(key)) keys.push(key);
  }
  const differ = varyingKeys(facts);
  const rank = (key: string): number => (key === colorBy ? 0 : /^jobs?(_ids?)?$/.test(key) ? 2 : 1);
  return {
    differ: keys.filter((key) => differ.includes(key)).sort((a, b) => rank(a) - rank(b)),
    same: keys.filter((key) => !differ.includes(key)),
  };
};

/** "Parameters that differ: system, min_step, window, job. Same kind and tol." */
export const parameterDiffSentence = ({ differ, same }: ParameterDiff): string => {
  const list = (keys: readonly string[]): string =>
    keys.length <= 1
      ? (keys[0] ?? "")
      : `${keys.slice(0, -1).join(", ")} and ${keys[keys.length - 1]}`;
  const parts = [
    differ.length > 0 ? `Parameters that differ: ${differ.join(", ")}.` : "No parameter differs.",
    same.length > 0 ? `Same ${list(same)}.` : "",
  ];
  return parts.filter(Boolean).join(" ");
};

/** The kind most runs have: what the Metrics tab narrows to first. */
export const defaultKind = (facts: readonly RunFacts[]): string | null => {
  const counts = new Map<string, number>();
  for (const fact of facts) if (fact.kind) counts.set(fact.kind, (counts.get(fact.kind) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || naturalCompare(a[0], b[0]));
  return counts.size > 1 ? (ranked[0]?.[0] ?? null) : null;
};

/** The latest value of `key` a run logged; null when it logged none. */
export const latestValue = (run: RunSeries | undefined, key: string): number | null => {
  const series = run?.series.find((entry) => entry.key === key);
  const last = series?.points.at(-1);
  return last ? last.y : null;
};

/** The metric the Runs table shows: the first chart the Metrics tab draws. */
export const headlineKey = (runs: readonly RunSeries[]): string | null =>
  panelKeys(runs)[0] ?? null;

/**
 * A panel's axes: x from 0 to its last step (or the shared range), and on a
 * log axis a y range a little outside the data with 1-2-5 ticks, so labels
 * read 100 · 200 · 500 · 1k rather than every minor tick.
 */
export const panelAxes = (
  rows: readonly { x: number; y: number | null; dot?: boolean }[],
  log: boolean,
  shared: readonly [number, number] | undefined,
): {
  xDomain?: readonly [number, number];
  yDomain?: readonly [number, number];
  yValues?: number[];
} => {
  const xs = rows.map((row) => row.x).filter(Number.isFinite);
  const xDomain: readonly [number, number] | undefined =
    shared ?? (xs.length > 0 ? [Math.min(0, ...xs), Math.max(...xs)] : undefined);
  if (!log) return xDomain ? { xDomain } : {};
  const range = yRange(
    rows.flatMap((row) =>
      typeof row.y === "number" ? [{ x: row.x, y: row.y, dot: row.dot ?? false }] : [],
    ),
    true,
  );
  if (!range) return xDomain ? { xDomain } : {};
  return {
    ...(xDomain ? { xDomain } : {}),
    yDomain: range.domain,
    ...(range.ticks ? { yValues: range.ticks } : {}),
  };
};
