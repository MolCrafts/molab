/**
 * Vega-Lite specs for MolPlot's panels, in the app's type and palette (the
 * overview charts' `baseConfig`): a series panel (smoothed line over the raw
 * one at 25%), and a run's own Vega-Lite figure (`*.mlp.vl.json`) restyled to
 * match. Line colours arrive resolved on each row. Pure: no React, no DOM.
 */

import type { VegaLiteSpec } from "@molcrafts/ui-vega-lite";
import {
  asSpec,
  baseConfig,
  type OverviewPalette,
} from "@/app/components/entity/gauges/vega/common";
import { BAND_OPACITY } from "@/lib/chart-tokens";
import { STEP_TICK_EXPR } from "@/lib/format";
import { DASH_PATTERNS } from "./panel-data";

/** Chart height of a panel in the grid, and of a panel alone or enlarged. */
export const PANEL_HEIGHT = 140;
export const PANEL_HEIGHT_WIDE = 320;

/** The raw trace behind a smoothed line. */
const RAW_OPACITY = 0.25;

export interface SeriesSpecOptions {
  height: number;
  time: boolean;
  log: boolean;
  /** Vega expression of a y tick label (`axisLabelExpr`). */
  yLabels: string;
  raw: boolean;
  /** The x axis title; defaults to "step", or "time" on a time axis. */
  xTitle?: string;
  /** One x range for several panels ("Shared x"); each panel fits its own data otherwise. */
  xDomain?: readonly [number, number];
  /** A fixed y range (not rounded out); Vega's nice range otherwise. */
  yDomain?: readonly [number, number];
  /** The y tick values (a log axis at 1-2-5); Vega's own ticks otherwise. */
  yValues?: readonly number[];
}

const config = (p: OverviewPalette) => ({
  ...baseConfig(p),
  mark: { cursor: "default" },
  axis: {
    ...baseConfig(p).axis,
    titleFont: p.font,
    titleFontSize: 12,
    titleFontWeight: "normal",
    titleColor: p.muted,
  },
});

const xEncoding = (time: boolean, title: string, domain?: readonly [number, number]) => ({
  field: "x",
  type: time ? "temporal" : "quantitative",
  scale: { nice: false, zero: false, ...(domain ? { domain: [...domain] } : {}) },
  axis: {
    // The x axis is always titled ("step", "time (ps)").
    title,
    // Each tick formatted alone: an axis `format` shares one SI prefix ("0k").
    ...(time ? {} : { labelExpr: STEP_TICK_EXPR }),
    tickCount: 3,
    grid: false,
    ticks: false,
    labelPadding: 4,
    labelFlush: true,
  },
});

const yEncoding = (field: "y" | "raw", options: SeriesSpecOptions) => ({
  field,
  type: "quantitative",
  scale: {
    ...(options.log ? { type: "log" } : { type: "linear", zero: false }),
    ...(options.yDomain ? { domain: [...options.yDomain], nice: false } : { nice: true }),
  },
  axis: {
    labelExpr: options.yLabels,
    tickCount: 4,
    ...(options.yValues ? { values: [...options.yValues] } : {}),
    grid: true,
    gridOpacity: 0.5,
    domain: false,
    ticks: false,
    labelPadding: 4,
  },
});

const lineEncoding = {
  color: { field: "color", type: "nominal", scale: null, legend: null },
  strokeDash: {
    field: "dash",
    type: "nominal",
    scale: { domain: DASH_PATTERNS.map((_, index) => String(index)), range: DASH_PATTERNS },
    legend: null,
  },
  detail: { field: "key" },
};

const positive = (field: string, log: boolean) => (log ? [{ filter: `datum.${field} > 0` }] : []);

/** Rows that carry a spread; on a log axis its low end must stay positive. */
const spread = (log: boolean) => [
  { filter: "isValid(datum.lo) && isValid(datum.hi)" },
  ...(log ? [{ filter: "datum.lo > 0" }] : []),
];

/**
 * One panel of series rows (`data: rows`): a line per series, its ± sd band
 * at 20 % behind it, evaluations as dots with error bars. Every mark is
 * clipped to the plot area. No event or annotation marks: data only.
 */
export const seriesSpec = (p: OverviewPalette, options: SeriesSpecOptions): VegaLiteSpec => {
  const x = xEncoding(
    options.time,
    options.xTitle ?? (options.time ? "time" : "step"),
    options.xDomain,
  );
  const y = yEncoding("y", options);
  const rawLayer = {
    transform: [{ filter: "!datum.dot" }, ...positive("raw", options.log)],
    mark: { type: "line", strokeWidth: 1, opacity: RAW_OPACITY, clip: true },
    encoding: { x, y: yEncoding("raw", options), ...lineEncoding },
  };
  const colour = { field: "color", type: "nominal", scale: null, legend: null };
  return asSpec({
    height: options.height,
    autosize: { type: "fit", contains: "padding" },
    padding: { left: 0, right: 4, top: 4, bottom: 0 },
    data: { name: "rows" },
    layer: [
      {
        // Train ± sd: a band behind its line.
        transform: [{ filter: "!datum.dot" }, ...spread(options.log)],
        mark: { type: "area", opacity: BAND_OPACITY, clip: true },
        encoding: {
          x,
          y: { ...yEncoding("y", options), field: "lo" },
          y2: { field: "hi" },
          color: colour,
          detail: { field: "key" },
        },
      },
      ...(options.raw ? [rawLayer] : []),
      {
        transform: positive("y", options.log),
        mark: { type: "line", strokeWidth: 1.5, clip: true },
        encoding: { x, y, ...lineEncoding },
      },
      {
        // Eval ± sd: an error bar per measurement…
        transform: [{ filter: "datum.dot" }, ...spread(options.log)],
        mark: { type: "rule", strokeWidth: 1, clip: true },
        encoding: {
          x,
          y: { field: "lo", type: "quantitative" },
          y2: { field: "hi" },
          color: colour,
        },
      },
      {
        // …and its dot.
        transform: [{ filter: "datum.dot" }, ...positive("y", options.log)],
        mark: { type: "point", filled: true, size: 24, opacity: 1, clip: true },
        encoding: { x, y: { field: "y", type: "quantitative" }, color: colour },
      },
      {
        // Invisible hit targets: a tooltip naming the line, its x and its value.
        // Clipped like the rest: an unclipped point outside the y range (a
        // warm-up spike) would make the fit autosize shrink the plot to nothing.
        // A dense line marks most rows `hit: false` (decimate.ts): a few hundred targets, not one per point.
        transform: [{ filter: "datum.hit !== false" }, ...positive("y", options.log)],
        mark: { type: "point", filled: true, size: 60, opacity: 0, clip: true },
        encoding: { x, y: { field: "y", type: "quantitative" }, tooltip: { field: "tip" } },
      },
    ],
    config: config(p),
  });
};

const markColors = (color: string) =>
  Object.fromEntries(
    ["mark", "line", "point", "bar", "area", "rule", "tick", "circle", "square"].map((mark) => [
      mark,
      { color },
    ]),
  );

/**
 * A run's own figure, drawn as authored but in the app's type, in its file's
 * colour, sized to the panel. Its title is dropped: the panel names it.
 */
export const figureSpec = (
  p: OverviewPalette,
  authored: Record<string, unknown>,
  color: string,
  height: number,
  stacked = false,
): VegaLiteSpec => {
  // Concat owns each child size. A fit autosize or a root width is invalid here.
  if (authored.concat || authored.hconcat || authored.vconcat) {
    return asSpec(stacked ? stackPanels(authored) : authored);
  }
  const { title: _title, width: _width, height: _height, config: own, ...rest } = authored;
  return asSpec({
    ...rest,
    height,
    autosize: { type: "fit", contains: "padding" },
    padding: { left: 0, right: 4, top: 4, bottom: 0 },
    config: {
      ...config(p),
      ...markColors(color),
      ...(own && typeof own === "object" ? own : {}),
      // Authored axis titles stay, in the app's type; no title is invented.
      axis: {
        ...config(p).axis,
        titleFont: p.font,
        titleFontSize: 12,
        titleFontWeight: "normal",
        titleColor: p.muted,
        // A narrow panel drops colliding tick labels instead of running them together.
        labelOverlap: true,
        labelSeparation: 6,
        labelFlush: true,
        ...(own as { axis?: object } | undefined)?.axis,
      },
    },
  });
};

/** Width of one stacked panel: a narrow column shows each panel at full width. */
const STACKED_WIDTH = 360;

/** Side-by-side panels of an authored figure, one above the other. */
export const stackPanels = (node: Record<string, unknown>): Record<string, unknown> => {
  const children = (key: string) => node[key] as Record<string, unknown>[];
  if (node.hconcat || node.concat) {
    const { hconcat: _h, concat: _c, columns: _n, ...rest } = node;
    const panels = children(node.hconcat ? "hconcat" : "concat").map((child) =>
      typeof child.width === "number"
        ? { ...stackPanels(child), width: STACKED_WIDTH }
        : stackPanels(child),
    );
    return { ...rest, vconcat: panels };
  }
  if (node.vconcat) return { ...node, vconcat: children("vconcat").map(stackPanels) };
  return node;
};

/** The authored figure's title, when it is plain text. */
export const figureTitle = (authored: Record<string, unknown>): string | null => {
  const title = authored.title;
  if (typeof title === "string") return title;
  if (
    title &&
    typeof title === "object" &&
    typeof (title as { text?: unknown }).text === "string"
  ) {
    return (title as { text: string }).text;
  }
  return null;
};

/** Parse a `*.mlp.vl.json` file; throws when it is not a Vega-Lite object. */
export const parseFigure = (text: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The figure is not a Vega-Lite object.");
  }
  return parsed as Record<string, unknown>;
};
