import { plot } from "@/lib/chart-tokens";

// ─────────────────────────────────────────────────────────────────────────────
// Specs of the status bar, the tasks on their clock and a result along a swept
// parameter. One hover/click grammar (`common.ts`). Pure: no React, no DOM.
// ─────────────────────────────────────────────────────────────────────────────

import type { VegaLiteSpec } from "@/plugins/molplot";
import {
  asSpec,
  baseConfig,
  emphasis,
  hoverParam,
  MONO as MONO_FONT,
  type OverviewPalette,
  tooltip,
} from "./common";

const clockFormat = (spanMs: number): string => (spanMs <= 36 * 60 * 60 * 1000 ? "%H:%M" : "%a %d");

export const STATUS_BAR_HEIGHT = plot.bar.regular;

/**
 * One group's status composition as a single stacked bar, for a Preview-width
 * column. Counts are in the tooltip; the key under it names the colours.
 */
export const statusBarSpec = (p: OverviewPalette): VegaLiteSpec =>
  asSpec({
    height: STATUS_BAR_HEIGHT,
    autosize: { type: "fit", contains: "padding" },
    padding: 0,
    data: { name: "mix" },
    mark: { type: "bar", height: STATUS_BAR_HEIGHT, strokeWidth: plot.line.thin },
    encoding: {
      x: { field: "count", type: "quantitative", stack: "normalize", axis: null },
      order: { field: "sorder" },
      fill: {
        condition: { test: "datum.outline", value: p.ground },
        field: "color",
        type: "nominal",
        scale: null,
        legend: null,
      },
      // An outlined state (queued) keeps its colour as the stroke, or it would vanish.
      stroke: {
        condition: { test: "datum.outline", field: "color", type: "nominal", scale: null },
        value: p.ground,
      },
      tooltip,
    },
    config: baseConfig(p),
  });

// ── Tasks on a clock ─────────────────────────────────────────────────────────

export const CLOCK_ROW = plot.row.compact;
/** What the time axis takes below the rows (label + padding). */
export const CLOCK_AXIS = plot.row.axis;

/**
 * One attempt's tasks on its clock (L04): neutral bars, the status only as a
 * mark at the end (a failure's red tick), live work in the running colour to
 * now, and a word where a task that never started would be. Row labels live
 * beside the chart (glyph + name), so the y axis draws nothing.
 */
export const taskClockSpec = (
  p: OverviewPalette,
  rows: number,
  window: { from: number; to: number },
): VegaLiteSpec => {
  const y = {
    field: "order",
    type: "ordinal",
    scale: { paddingInner: 0, paddingOuter: 0 },
    axis: null,
  } as const;
  const x = {
    type: "temporal",
    scale: { domain: [window.from, window.to] },
    axis: {
      orient: "bottom",
      format: clockFormat(window.to - window.from),
      tickCount: plot.axis.regular,
      labelOverlap: "greedy",
      labelSeparation: plot.inset.large,
      labelFlush: true,
      grid: true,
      gridOpacity: plot.opacity.grid,
      domain: false,
      ticks: false,
      labelPadding: plot.inset.medium,
    },
  } as const;
  return asSpec({
    height: Math.max(1, rows) * CLOCK_ROW,
    autosize: { type: "fit", contains: "padding" },
    // Fit takes the axis out of the height it is given (rows + CLOCK_AXIS), leaving 24px a row.
    padding: { left: 0, right: plot.gutter.small, top: 0, bottom: 0 },
    data: { name: "tasks" },
    layer: [
      {
        params: [hoverParam],
        transform: [{ filter: "datum.bar" }],
        mark: { type: "bar", height: plot.bar.thin, cornerRadius: plot.fineRadius },
        encoding: {
          y,
          x: { ...x, field: "start" },
          x2: { field: "end" },
          fill: {
            condition: { test: "datum.live", value: p.status.running },
            value: p.muted,
          },
          fillOpacity: {
            condition: { test: "datum.live", value: plot.emphasis.live },
            value: plot.emphasis.partial,
          },
          opacity: emphasis,
          tooltip,
        },
      },
      {
        transform: [{ filter: "datum.bar && datum.mark" }],
        mark: {
          type: "tick",
          orient: "vertical",
          thickness: plot.line.strong,
          size: plot.mark.small,
        },
        encoding: {
          y,
          x: { ...x, field: "end" },
          color: { field: "mark", type: "nominal", scale: null, legend: null },
          tooltip,
        },
      },
      {
        transform: [{ filter: "!datum.bar" }],
        mark: {
          type: "text",
          align: "left",
          baseline: "middle",
          dx: plot.inset.small,
          fontSize: plot.font.label,
        },
        encoding: {
          y,
          x: { ...x, field: "anchor" },
          text: { field: "note" },
          color: { value: p.muted },
        },
      },
    ],
    config: baseConfig(p),
  });
};

// ── One run among its siblings, on the swept axis ────────────────────────────

export const SWEEP_HEIGHT = plot.frame.sweep;

/**
 * The experiment's key result along its swept parameter (L04): one line per
 * combination of the other varying values, the run's own line in the accent
 * and its point ringed. A run without the result (failed, still going) sits
 * at the top edge in its status colour. Hover names a run, click opens it.
 */
export const sweepSpec = (
  p: OverviewPalette,
  axis: { labels: string[]; log: boolean; domain: [number, number]; small: boolean },
): VegaLiteSpec => {
  // A quantitative axis over the swept values' order, labelled with the values:
  // a discrete scale would size the chart by its own step instead of the column.
  const x = {
    field: "xOrder",
    type: "quantitative",
    scale: {
      domain: [-0.25, Math.max(1, axis.labels.length - 1) + 0.25],
      nice: false,
      zero: false,
    },
    axis: {
      values: axis.labels.map((_label, index) => index),
      labelExpr: `${JSON.stringify(axis.labels)}[datum.value]`,
      domain: false,
      ticks: false,
      grid: true,
      gridOpacity: plot.opacity.grid,
      labelPadding: plot.inset.medium,
    },
  } as const;
  const y = {
    field: "plotY",
    type: "quantitative",
    scale: { type: axis.log ? "log" : "linear", domain: axis.domain, nice: false, zero: false },
    axis: {
      labelExpr:
        axis.log || axis.small
          ? "datum.value == 0 ? '0' : format(datum.value, '.1~e')"
          : "format(datum.value, '~g')",
      tickCount: plot.axis.few,
      grid: true,
      gridOpacity: plot.opacity.grid,
      domain: false,
      ticks: false,
      labelPadding: plot.inset.small,
    },
  } as const;
  return asSpec({
    height: SWEEP_HEIGHT,
    autosize: { type: "fit", contains: "padding" },
    padding: { left: 0, right: plot.gutter.wide, top: plot.inset.large, bottom: 0 },
    data: { name: "points" },
    layer: [
      {
        transform: [{ filter: "datum.y != null && !datum.own" }],
        mark: {
          type: "line",
          strokeWidth: plot.line.thin,
          color: p.muted,
          opacity: plot.opacity.guide,
        },
        encoding: { x, y, detail: { field: "series" } },
      },
      {
        transform: [{ filter: "datum.y != null && datum.own" }],
        mark: { type: "line", strokeWidth: plot.line.strong, color: p.accent },
        // One line per series: on an experiment's chart every series is "own".
        encoding: { x, y, detail: { field: "series" } },
      },
      {
        params: [hoverParam],
        transform: [{ filter: "datum.y != null && !datum.self" }],
        mark: { type: "point", filled: true, size: plot.mark.sample },
        encoding: {
          x,
          y,
          fill: { condition: { test: "datum.own", value: p.accent }, value: p.muted },
          opacity: emphasis,
          tooltip,
        },
      },
      {
        transform: [{ filter: "datum.self" }],
        mark: {
          type: "point",
          filled: true,
          size: plot.mark.selected,
          strokeWidth: plot.line.bold,
          stroke: p.ink,
        },
        encoding: {
          x,
          y,
          fill: { field: "color", type: "nominal", scale: null, legend: null },
          tooltip,
        },
      },
      {
        transform: [{ filter: "datum.label != null" }],
        mark: {
          type: "text",
          align: "left",
          baseline: "middle",
          dx: plot.inset.medium,
          fontSize: plot.font.label,
          font: MONO_FONT,
        },
        encoding: {
          x,
          y,
          text: { field: "label" },
          color: { condition: { test: "datum.own", value: p.ink }, value: p.muted },
        },
      },
    ],
    config: baseConfig(p),
  });
};
