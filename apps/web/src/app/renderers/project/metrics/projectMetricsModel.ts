/**
 * The project Metrics tab, as data: which rows a saved view has (one per value
 * of its `rowsBy` parameter), which run feeds each panel of a row, and the
 * chart rows (`PanelRow`) each panel draws. Pure: no React, no network.
 *
 * A panel's `metric` selects series from a run the way readers name them:
 *
 * - exactly (`eval/F_RMSE`): that series;
 * - as a name under any group (`F_RMSE`): `train/F_RMSE` as a line on its
 *   ± sd band, `eval/F_RMSE` as dots with error bars;
 * - as a group (`rho`): every series under it, `rho/T250` … one line per
 *   temperature, coloured by the absolute ramp, dashed by rank.
 *
 * A `<key>_sd` series is the spread of `<key>`, never a line of its own.
 */

import type { MetricsPanel, MetricsView } from "@/api/projects";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { hasResult, normalizeStatus, type StatusKey } from "@/app/status/vocabulary";
import { TEMPERATURE_RAMP } from "@/lib/chart-tokens";
import {
  buildRunLabel,
  formatMetricName,
  formatMetricTitle,
  formatQuantity,
  formatValue,
} from "@/lib/format";
import type { PanelRow } from "@/plugins/molplot/panel-data";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";

/** Parameters that identify a job, not a choice: never offered as Rows by. */
const NOT_A_ROW = new Set(["job", "jobs", "job_id", "job_ids"]);

/** Series groups that are evaluations: drawn as dots with error bars. */
const EVAL_GROUPS = new Set(["eval", "test", "valid", "validation"]);

/** A run as the tab uses it: its row, status and the attempt whose files it reads. */
export interface MetricsRun {
  run: WorkspaceRunRow;
  status: StatusKey;
  executionId: string;
  /** Kind of the run (`train-monitor`), or null. */
  kind: string | null;
  /** When the latest attempt finished (ms), or created. */
  at: number;
}

const paramText = (value: unknown): string | null =>
  typeof value === "string" && value !== ""
    ? value
    : typeof value === "number" && Number.isFinite(value)
      ? String(value)
      : null;

const latestAttempt = (run: WorkspaceRunRow) =>
  [...run.executions].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).at(-1);

/** Runs with an attempt, with their status and the attempt to read. */
export const metricsRunsOf = (rows: readonly WorkspaceRunRow[]): MetricsRun[] =>
  rows.flatMap((run) => {
    const attempt = latestAttempt(run);
    if (!attempt) return [];
    const display = (attempt as { displayStatus?: string | null }).displayStatus;
    return [
      {
        run,
        status: normalizeStatus(display ?? attempt.status),
        executionId: attempt.executionId,
        kind: paramText(run.parameters.kind),
        at: Date.parse(attempt.finishedAt ?? attempt.createdAt) || 0,
      },
    ];
  });

/** Runs the view is about: its experiments (all when it names none). */
export const scopedRuns = (view: MetricsView, runs: readonly MetricsRun[]): MetricsRun[] => {
  const experiments = new Set(view.experiments ?? []);
  return experiments.size === 0
    ? [...runs]
    : runs.filter((item) => experiments.has(item.run.experimentName));
};

const panelsOf = (view: MetricsView): MetricsPanel[] => [
  ...(view.overlay ? [view.overlay] : []),
  ...(view.panels ?? []),
];

const fromSource = (item: MetricsRun, panel: MetricsPanel): boolean =>
  !panel.source || item.kind === panel.source;

/** Parameters whose values could make the rows, most shared first. */
export const rowParameters = (runs: readonly MetricsRun[]): string[] => {
  const counts = new Map<string, Set<string>>();
  for (const { run } of runs) {
    for (const [key, value] of Object.entries(run.parameters)) {
      const text = paramText(value);
      if (NOT_A_ROW.has(key) || text === null) continue;
      counts.set(key, (counts.get(key) ?? new Set()).add(text));
    }
  }
  return [...counts.entries()]
    .filter(([, values]) => values.size > 1)
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
    .map(([key]) => key);
};

export interface MetricsRow {
  value: string;
  /** Category colour index: the row's place among rows that have runs. */
  index: number;
  /** No run has this value yet (`view.planned`). */
  planned: boolean;
}

const natural = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/**
 * The view's rows: every value of `rowsBy` among runs some panel reads,
 * in natural order (dp5 before dp25), then the planned values with no run.
 */
export const rowsOf = (view: MetricsView, runs: readonly MetricsRun[]): MetricsRow[] => {
  const panels = panelsOf(view);
  const values = new Set<string>();
  for (const item of runs) {
    const value = paramText(item.run.parameters[view.rowsBy]);
    if (value === null) continue;
    if (panels.length === 0 || panels.some((panel) => fromSource(item, panel))) values.add(value);
  }
  const present = [...values].sort(natural);
  const planned = (view.planned ?? []).filter((value) => !values.has(value));
  return [
    ...present.map((value, index) => ({ value, index, planned: false })),
    ...planned.map((value, index) => ({ value, index: present.length + index, planned: true })),
  ];
};

/**
 * The run that feeds `panel` in the row `value`: of that row's runs of the
 * panel's kind, the newest with a result (succeeded or stopped), else the
 * newest at all. A superseded failure therefore never outranks its rerun.
 */
export const runFor = (
  view: MetricsView,
  runs: readonly MetricsRun[],
  value: string,
  panel: MetricsPanel,
): MetricsRun | null => {
  const candidates = runs
    .filter(
      (item) => paramText(item.run.parameters[view.rowsBy]) === value && fromSource(item, panel),
    )
    .sort((a, b) => Number(hasResult(b.status)) - Number(hasResult(a.status)) || b.at - a.at);
  return candidates[0] ?? null;
};

/** The runs behind a row, one per distinct run, in panel order. */
export const rowRuns = (
  view: MetricsView,
  runs: readonly MetricsRun[],
  value: string,
): MetricsRun[] => {
  const seen = new Map<string, MetricsRun>();
  for (const panel of panelsOf(view)) {
    const item = runFor(view, runs, value, panel);
    if (item && !seen.has(item.run.id)) seen.set(item.run.id, item);
  }
  return [...seen.values()];
};

/** What follows the job id under a row: the label's parts past kind and row value ("500k"). */
export const runQualifier = (item: MetricsRun, rowValue: string): string => {
  const parts = buildRunLabel(item.run.parameters).label.split(" · ");
  return parts
    .filter((part, index) => !(index === 0 && part === item.kind) && part !== rowValue)
    .join(" · ");
};

// ── Series selection ───────────────────────────────────────────────────────

export interface SelectedLine {
  key: string;
  series: ScalarSeries;
  spread: ScalarSeries | null;
  /** Legend text: "train", "eval", "250 K". */
  label: string;
  /** Evaluations: dots with error bars. */
  dot: boolean;
  /** A temperature series' kelvin, when its name carries one (`T250`, `T363a`). */
  kelvin: number | null;
}

const TEMPERATURE = /^T(\d+(?:\.\d+)?)[a-z]?$/i;
const RAMP_MIN = TEMPERATURE_RAMP.light[0]?.kelvin ?? 0;
const RAMP_MAX = TEMPERATURE_RAMP.light.at(-1)?.kelvin ?? Number.POSITIVE_INFINITY;

const groupOf = (key: string): string => (key.includes("/") ? key.slice(0, key.indexOf("/")) : "");
const nameOf = (key: string): string => (key.includes("/") ? key.slice(key.indexOf("/") + 1) : key);

/**
 * The lines one panel draws from one run's series. A temperature outside the
 * ramp (250–473 K) has no colour of its own and is left out; a temperature
 * logged twice (T363a, T363b) is drawn once, from the first in name order.
 */
export const selectLines = (metric: string, series: readonly ScalarSeries[]): SelectedLine[] => {
  const byKey = new Map(series.map((item) => [item.key, item]));
  const lines: SelectedLine[] = [];
  const kelvins = new Set<number>();
  for (const item of [...series].sort((a, b) => natural(a.key, b.key))) {
    if (item.key.endsWith("_sd")) continue;
    const exact = item.key === metric;
    const named = !exact && nameOf(item.key) === metric && groupOf(item.key) !== "";
    const grouped = !exact && groupOf(item.key) === metric;
    if (!exact && !named && !grouped) continue;
    const spread = byKey.get(`${item.key}_sd`) ?? null;
    if (grouped) {
      const match = TEMPERATURE.exec(nameOf(item.key));
      const kelvin = match ? Number(match[1]) : null;
      if (kelvin !== null) {
        if (kelvin < RAMP_MIN || kelvin > RAMP_MAX || kelvins.has(kelvin)) continue;
        kelvins.add(kelvin);
      }
      lines.push({
        key: item.key,
        series: item,
        spread,
        label: kelvin !== null ? `${kelvin} K` : nameOf(item.key),
        dot: false,
        kelvin,
      });
      continue;
    }
    const group = groupOf(item.key);
    lines.push({
      key: item.key,
      series: item,
      spread,
      label: group || formatMetricName(item.key),
      dot: EVAL_GROUPS.has(group),
      kelvin: null,
    });
  }
  // Temperatures read cold to hot; lines before dots so dots sit on top.
  return lines.sort(
    (a, b) =>
      (a.kelvin ?? 0) - (b.kelvin ?? 0) || Number(a.dot) - Number(b.dot) || natural(a.key, b.key),
  );
};

export interface ChartLine {
  id: string;
  label: string;
  color: string;
  /** Index into the chart's dash patterns: 0 solid, 1 long dash, 2 short dash. */
  dash: number;
  line: SelectedLine;
  /** The legend's text when it is not the line's own ("peo_dp5_n4", not "… ± sd"). */
  legend?: string;
}

/** Chart rows for `seriesSpec`, x scaled by `xPerStep` (steps when null). */
export const chartRows = (
  lines: readonly ChartLine[],
  xPerStep: number | null | undefined,
  unit: string | null | undefined,
): PanelRow[] =>
  lines.flatMap(({ id, label, color, dash, line }) => {
    const spreads = new Map((line.spread?.points ?? []).map((point) => [point.step, point.y]));
    return line.series.points.map((point) => {
      const sd = spreads.get(point.step);
      const x = xPerStep ? point.step * xPerStep : point.step;
      return {
        key: id,
        label,
        x,
        y: point.y,
        raw: point.y,
        color,
        dash: String(dash),
        tip: `${label} · ${formatValue(point.y, unit ?? undefined)}`,
        lo: sd === undefined ? null : point.y - sd,
        hi: sd === undefined ? null : point.y + sd,
        dot: line.dot,
      };
    });
  });

/** The legend entry a line draws: "train ± sd" on a band, "eval ± sd" as a dot. */
export const legendOf = (line: ChartLine) => ({
  id: line.id,
  label: line.legend ?? (line.line.spread ? `${line.label} ± sd` : line.label),
  color: line.color,
  mark: line.line.dot
    ? ("errdot" as const)
    : line.line.spread
      ? ("band" as const)
      : ("line" as const),
  dash: line.dash,
});

/** A panel's title: quantity and unit, "F RMSE (meV/Å)", "density (g/cm³)". */
export const panelTitle = (panel: MetricsPanel): string =>
  panel.title
    ? formatQuantity(panel.title, panel.unit)
    : formatMetricTitle(panel.metric, panel.unit);

/** x extent of rows, for Shared x. */
export const xExtent = (rows: readonly PanelRow[]): [number, number] | null => {
  if (rows.length === 0) return null;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    lo = Math.min(lo, row.x);
    hi = Math.max(hi, row.x);
  }
  // Steps and times count from zero: the axis starts there, so a run that
  // began late reads as late.
  return [lo >= 0 ? 0 : lo, hi];
};

/** A run kind as a caption: "teacher-md" reads "teacher MD". */
export const kindCaption = (kind: string): string =>
  kind
    .split(/[-_]/)
    .map((word) => (/^(md|nve|npt|nvt|dft|mlp)$/i.test(word) ? word.toUpperCase() : word))
    .join(" ");

/** The union of extents; null when none. */
export const unionExtent = (
  extents: readonly ([number, number] | null)[],
): [number, number] | null => {
  const present = extents.filter((extent): extent is [number, number] => extent !== null);
  if (present.length === 0) return null;
  return [Math.min(...present.map((e) => e[0])), Math.max(...present.map((e) => e[1]))];
};

/** The view a project with no saved view starts from: rows by its most varied parameter. */
export const defaultView = (runs: readonly MetricsRun[]): MetricsView => ({
  name: "Metrics",
  rowsBy: rowParameters(runs)[0] ?? "system",
  experiments: [],
  overlay: null,
  panels: [],
  sharedX: false,
  planned: [],
});

/** Log ticks at 1, 2 and 5 per decade inside [lo, hi]: 100, 200, 500, 1k, 2k. */
export const logTicks = (lo: number, hi: number): number[] => {
  if (!(lo > 0) || !(hi > lo)) return [];
  const ticks: number[] = [];
  for (let exp = Math.floor(Math.log10(lo)); exp <= Math.ceil(Math.log10(hi)); exp += 1) {
    for (const mantissa of [1, 2, 5]) {
      const value = mantissa * 10 ** exp;
      if (value >= lo && value <= hi) ticks.push(Number(value.toPrecision(3)));
    }
  }
  // Many decades: the decades alone.
  return ticks.length > 6 ? ticks.filter((value) => Number.isInteger(Math.log10(value))) : ticks;
};

/**
 * The y range a panel draws: its lines' values, padded, so a wide ± sd band
 * is clipped at the plot edge instead of stretching the axis. On a log axis
 * the ticks are 1-2-5 per decade.
 */
export const yRange = (
  rows: readonly PanelRow[],
  log: boolean,
): { domain: [number, number]; ticks?: number[]; labels?: string } | null => {
  const ys = rows.map((row) => row.y).filter((y) => Number.isFinite(y) && (!log || y > 0));
  if (ys.length === 0) return null;
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  if (log) {
    const domain: [number, number] = [lo / 1.25, hi * 1.25];
    const ticks = logTicks(domain[0], domain[1]);
    return ticks.length >= 2 ? { domain, ticks } : { domain };
  }
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
  const domain: [number, number] = [lo - pad, hi + pad];
  const ticks = linearTicks(domain[0], domain[1]);
  if (ticks.length < 2) return { domain };
  // One decimal place more than the step needs: 0.8, 1.0, 1.2 (never "1" beside "1.2").
  const step = (ticks[1] as number) - (ticks[0] as number);
  const decimals = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
  return { domain, ticks, labels: `format(datum.value, '.${decimals}f')` };
};

/** At most four round linear ticks inside [lo, hi]: 0.8, 1.0, 1.2. */
export const linearTicks = (lo: number, hi: number): number[] => {
  if (!(hi > lo)) return [];
  const raw = (hi - lo) / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const ticks: number[] = [];
  for (let value = Math.ceil(lo / step) * step; value <= hi + step * 1e-9; value += step)
    ticks.push(Number(value.toPrecision(6)));
  return ticks;
};
