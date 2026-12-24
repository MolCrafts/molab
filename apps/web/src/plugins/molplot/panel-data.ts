import { plot } from "@/lib/chart-tokens";
/**
 * The Style panel's settings, and a panel's lines turned into the rows its
 * Vega chart draws. Pure: no React, no DOM.
 *
 * Per line: normalise (when the panel is), then drop spikes, then smooth —
 * a lone glitch must not yank the EMA. The raw values travel beside the
 * processed ones so the raw trace can sit faded behind the smoothed line.
 */

import {
  formatDateTime,
  formatNumber,
  formatSpread,
  formatStep,
  isLogByDefault,
} from "@/lib/format";
import { hitBudget, keepIndices, markHits, perLineBudget } from "./decimate";
import type { PanelLine, PanelModel } from "./figure-model";
import { normalizeSeries } from "./normalize";
import {
  DEFAULT_SCALAR_FORMAT,
  formatScalar,
  type ScalarFormat,
  type ScalarNotation,
} from "./scalar-format";
import { filterSpikes, smoothEma } from "./smoothing";

export type XAxis = "step" | "time";
/** `auto`: log for RMSE-like quantities (RMSE, MAE, loss), linear for the rest. */
export type YAxis = "auto" | "linear" | "log";

export interface MolplotStyle {
  /** EMA weight, 0 (raw) … 0.99. */
  smoothing: number;
  /** Draw the raw trace behind a smoothed or filtered line. */
  raw: boolean;
  spikeFilter: boolean;
  /** Spike threshold in robust σ. */
  spikeSigma: number;
  x: XAxis;
  y: YAxis;
  notation: ScalarNotation;
  digits: number;
  /** Records of one task; null for every task. */
  task: string | null;
}

export const DEFAULT_STYLE: MolplotStyle = {
  smoothing: 0.6,
  raw: true,
  spikeFilter: false,
  spikeSigma: 4,
  x: "step",
  y: "auto",
  notation: DEFAULT_SCALAR_FORMAT.notation,
  digits: 4,
  task: null,
};

export const scalarFormatOf = (style: MolplotStyle): ScalarFormat => ({
  notation: style.notation,
  significantDigits: style.digits,
});

/**
 * A Vega expression formatting one y-axis tick by Notation and Digits. Auto
 * keeps plain numbers below 1000 (0.8, not "800m") and SI prefixes above
 * (-1.089k).
 */
export const axisLabelExpr = (style: MolplotStyle): string => {
  const digits = Math.min(8, Math.max(1, Math.round(style.digits)));
  const value = "datum.value";
  if (style.notation === "scientific") return `format(${value}, '.${Math.max(0, digits - 1)}e')`;
  if (style.notation === "decimal") return `format(${value}, '.${digits}~r')`;
  return `abs(${value}) >= 1000 ? format(${value}, '.${digits}~s') : format(${value}, '.${digits}~g')`;
};

/** The line is processed, so a raw trace means something behind it. */
export const isProcessed = (style: MolplotStyle): boolean =>
  style.smoothing > 0 || style.spikeFilter;

/** Draw the faded raw trace. */
export const showsRaw = (style: MolplotStyle, panel?: PanelModel): boolean =>
  style.raw && isProcessed(panel ? styleFor(panel, style) : style);

const allPositive = (panel: PanelModel): boolean =>
  panel.lines.every((line) => line.series.points.every((point) => point.y > 0));

/**
 * Log needs positive values: a panel with a value at or below zero (an
 * energy, say) stays linear rather than drawing nothing, and a normalised
 * panel spans [0, 1] and stays linear too.
 */
export const logAxis = (style: MolplotStyle, panel: PanelModel): boolean =>
  wantsLog(style, panel) && !panel.normalised && allPositive(panel);

/** Log asked for: explicitly, or by default for an RMSE-like quantity. */
export const wantsLog = (style: MolplotStyle, panel: PanelModel): boolean =>
  style.y === "log" ||
  (style.y === "auto" &&
    (isLogByDefault(panel.title) || panel.lines.some((line) => isLogByDefault(line.series.key))));

/** The panel's note, saying when Log was asked for but could not be drawn. */
export const panelNote = (style: MolplotStyle, panel: PanelModel): string | undefined => {
  const refused = style.y === "log" && !panel.normalised && !allPositive(panel);
  const notes = [panel.note, refused ? "linear: values ≤ 0" : null].filter(Boolean);
  return notes.length > 0 ? notes.join(" · ") : undefined;
};

/** Dash patterns by index: solid, dashed, dotted, dash-dot. */
export const DASH_PATTERNS: readonly (readonly number[])[] = plot.seriesDashes;

/** A type, not an interface: Vega's data rows need an index signature. */
export type PanelRow = {
  key: string;
  label: string;
  x: number;
  raw: number;
  y: number;
  color: string;
  dash: string;
  tip: string;
  /** y − sd and y + sd when the line has a spread (band, or error bar); else null. */
  lo: number | null;
  hi: number | null;
  /** Drawn as a dot with an error bar (an evaluation), not only as a line. */
  dot: boolean;
};

/** Raw and processed values of one line, in point order. */
export const processLine = (
  values: readonly number[],
  normalised: boolean,
  style: MolplotStyle,
): { raw: number[]; y: number[] } => {
  const raw = normalised ? normalizeSeries(values, "minmax") : [...values];
  const cleaned = style.spikeFilter ? filterSpikes(raw, { nSigma: style.spikeSigma }) : raw;
  return { raw, y: style.smoothing > 0 ? smoothEma(cleaned, style.smoothing) : cleaned };
};

const xLabel = (x: number, axis: XAxis, name: string | undefined): string => {
  if (name) return `${name} ${formatNumber(x)}`;
  return axis === "time" ? formatDateTime(x) : `step ${formatStep(x)}`;
};

/** A panel on its own x column is a table or a set of results: nothing to smooth or time. */
const styleFor = (panel: PanelModel, style: MolplotStyle): MolplotStyle =>
  panel.x ? { ...style, x: "step", smoothing: 0, spikeFilter: false } : style;

const lineRows = (
  line: PanelLine,
  panel: PanelModel,
  chosen: MolplotStyle,
  maxPoints?: number,
): PanelRow[] => {
  const { normalised } = panel;
  const style = styleFor(panel, chosen);
  // A Time axis draws only what measured a wall clock; a position is no time.
  if (style.x === "time" && !line.series.timed) return [];
  const points = line.series.points;
  const { raw, y } = processLine(
    points.map((point) => point.y),
    normalised,
    style,
  );
  const format = scalarFormatOf(style);
  // A spread is an absolute sd at the same step; a normalised panel has none.
  const spread = normalised
    ? new Map<number, number>()
    : new Map((line.series.spread ?? []).map((point) => [point.step, point.y]));
  const dot = line.mark === "errdot";
  const xOf = (index: number) => {
    const point = points[index] as (typeof points)[number];
    return style.x === "time" ? point.wall : point.step;
  };
  // A row (and its tooltip text) only for the points drawn: smoothing above
  // ran over every point, the choice below is made on plain numbers.
  // Measurements (dots) are never thinned.
  const kept =
    maxPoints === undefined || dot
      ? points.map((_, index) => index)
      : keepIndices(
          points.map((_, index) => xOf(index)),
          y,
          maxPoints,
        );
  return kept.map((index) => {
    const point = points[index] as (typeof points)[number];
    const x = xOf(index);
    const sd = spread.get(point.step);
    const value = dot ? raw[index] : y[index];
    const shown = sd === undefined ? formatScalar(point.y, format) : formatSpread(point.y, sd);
    return {
      key: line.id,
      label: line.label,
      x,
      raw: raw[index],
      // Measurements are drawn as measured: no smoothing through dots.
      y: value,
      color: line.color,
      dash: String(line.dash % DASH_PATTERNS.length),
      tip: `${line.label} · ${xLabel(x, style.x, panel.x)} · ${shown}`,
      lo: sd === undefined ? null : value - sd,
      hi: sd === undefined ? null : value + sd,
      dot,
    };
  });
};

/** Every row of a panel's chart, one per point. */
export const panelRows = (panel: PanelModel, style: MolplotStyle): PanelRow[] =>
  panel.lines.flatMap((line) => lineRows(line, panel, style));

/**
 * The rows a panel's chart draws: each line thinned to the chart's budget
 * before its rows are built (`decimate.ts`), dense lines with a few hundred
 * tooltip targets. What every series chart hands to Vega.
 */
export const panelChartRows = (panel: PanelModel, style: MolplotStyle): PanelRow[] => {
  const perLine = perLineBudget(panel.lines.length);
  const hits = hitBudget(perLine);
  return panel.lines.flatMap((line) =>
    markHits(
      lineRows(line, panel, style, perLine),
      line.mark === "errdot" ? Number.POSITIVE_INFINITY : hits,
    ),
  );
};

/** One legend entry per line that draws something: a series absent from the plot is never listed. */
export const panelLegend = (
  panel: PanelModel,
  rows: readonly PanelRow[],
): {
  id: string;
  label: string;
  color: string;
  mark: "line" | "band" | "errdot";
  dash: number;
}[] => {
  const drawn = new Set(rows.map((row) => row.key));
  return panel.lines
    .filter((line) => drawn.has(line.id))
    .map((line) => {
      const spread = !panel.normalised && (line.series.spread?.length ?? 0) > 0;
      return {
        id: line.id,
        label: spread ? `${line.label} ± sd` : line.label,
        color: line.color,
        mark: line.mark === "errdot" ? "errdot" : spread ? "band" : "line",
        dash: line.dash % DASH_PATTERNS.length,
      };
    });
};

/** The latest value a panel shows in its header: the mean of its lines', when they are values. */
export const panelValue = (panel: PanelModel, style: MolplotStyle): string | undefined => {
  if (panel.normalised || panel.x || panel.lines.length === 0) return undefined;
  const latest = panel.lines.map((line) => line.series.latest);
  return formatScalar(
    latest.reduce((sum, value) => sum + value, 0) / latest.length,
    scalarFormatOf(style),
  );
};
