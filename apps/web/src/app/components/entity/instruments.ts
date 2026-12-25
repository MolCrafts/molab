import { plot } from "@/lib/chart-tokens";
/**
 * Chart specifications for overview instruments rendered by Molplot.
 *
 * Status is a horizontal bar, one category per row. A duration is a
 * histogram. Neither is an arc.
 */

import { webLightTheme } from "@fluentui/react-components";
import type { VegaLiteSpec } from "@/plugins/molplot";
import type { ChartTheme } from "@/plugins/molplot/MolplotSpecChart";

/** Fluent's `fontFamilyMonospace`, resolved: a canvas cannot read the CSS variable. */
export const INSTRUMENT_MONO = webLightTheme.fontFamilyMonospace;

/** Vega-Lite's own pointer selection. An empty selection leaves every bar at rest. */
const hoverEncoding = (ink: string) => ({
  opacity: {
    condition: { param: "hover", value: 1 },
    value: plot.emphasis.dim,
  },
  stroke: {
    condition: { param: "hover", empty: false, value: ink },
    value: "transparent",
  },
  strokeWidth: {
    condition: { param: "hover", empty: false, value: 1.5 },
    value: 0,
  },
  tooltip: { field: "tooltip", type: "nominal" as const, title: "tooltip" },
});

const chartConfig = (theme: ChartTheme) => ({
  font: INSTRUMENT_MONO,
  background: "transparent",
  view: { stroke: "transparent" },
  axis: {
    labelFont: INSTRUMENT_MONO,
    titleFont: INSTRUMENT_MONO,
    labelColor: theme.mutedForeground,
    tickColor: theme.border,
    domainColor: theme.foreground,
    gridColor: theme.border,
    grid: true,
    title: null,
  },
});

export interface BarDatum {
  id: string;
  label: string;
  value: number;
  tooltip: string;
}

/**
 * Ordinal columns. The named dataset is `bars` (`order`, `axis`, `value`).
 * `axis` may repeat a label with a zero-width suffix so blank ticks stay
 * distinct. `order` keeps the columns in data order.
 * One column is inset on the band so it stays a column. A series shares the
 * axis. Hover uses Vega's point selection: the bar under the pointer stays
 * full, the others recede, and `tooltip` is the sentence already on the row.
 */
export const barSpec = (theme: ChartTheme, single: boolean): VegaLiteSpec => {
  const axis = chartConfig(theme)?.axis;
  const rule = theme.border;
  const label = theme.mutedForeground;
  return {
    width: plot.frame.regular,
    height: plot.frame.short,
    background: "transparent",
    autosize: { type: "fit", contains: "padding" },
    padding: {
      left: plot.inset.xs,
      right: plot.gutter.tiny,
      top: plot.inset.medium,
      bottom: plot.inset.xs,
    },
    data: { name: "bars" },
    params: [{ name: "hover", select: { type: "point", on: "pointerover", clear: "pointerout" } }],
    mark: {
      type: "bar",
      color: theme.primary,
      cursor: "pointer",
      cornerRadiusTopLeft: plot.mark.radius,
      cornerRadiusTopRight: plot.mark.radius,
    },
    encoding: {
      ...hoverEncoding(theme.foreground),
      x: {
        field: "axis",
        type: "ordinal",
        sort: { field: "order", order: "ascending" },
        scale: single
          ? { paddingInner: plot.bar.compact, paddingOuter: plot.bar.single }
          : { paddingInner: plot.bar.inner, paddingOuter: plot.bar.outer },
        axis: {
          title: null,
          grid: false,
          domainColor: rule,
          tickColor: rule,
          labelColor: label,
          labelAngle: 0,
          labelOverlap: false,
          labelFlush: true,
          labelPadding: plot.inset.medium,
          labelLimit: plot.axis.limit,
          labelFontSize: plot.font.label,
          tickSize: 0,
        },
      },
      y: {
        field: "value",
        type: "quantitative",
        scale: { zero: true, nice: true },
        axis: {
          title: null,
          domain: false,
          ticks: false,
          tickCount: plot.axis.few,
          tickMinStep: 1,
          format: "d",
          gridColor: rule,
          labelColor: label,
          labelFontSize: plot.font.label,
          labelPadding: plot.inset.medium,
        },
      },
    },
    config: {
      ...chartConfig(theme),
      axis: {
        ...axis,
        domainColor: rule,
        tickColor: rule,
        gridColor: rule,
        labelColor: label,
        labelFontSize: plot.font.label,
      },
    },
  };
};

/**
 * Status mix as horizontal bars. The named dataset is `statuses`
 * (`order`, `label`, `value`, `color`). Color is the resolved status color.
 * `fit` keeps the category names inside the chart width.
 * Hover uses the same Vega point selection as the histogram.
 */
export const statusBarSpec = (theme: ChartTheme): VegaLiteSpec => {
  const axis = chartConfig(theme)?.axis;
  const rule = theme.border;
  const ink = theme.mutedForeground;
  return {
    width: plot.frame.compact,
    height: plot.frame.medium,
    background: "transparent",
    autosize: { type: "fit", contains: "padding" },
    padding: {
      left: plot.inset.xs,
      right: plot.inset.medium,
      top: plot.inset.xs,
      bottom: plot.inset.xs,
    },
    data: { name: "statuses" },
    params: [{ name: "hover", select: { type: "point", on: "pointerover", clear: "pointerout" } }],
    mark: { type: "bar", cursor: "pointer", cornerRadiusEnd: plot.mark.radius },
    encoding: {
      ...hoverEncoding(theme.foreground),
      y: {
        field: "label",
        type: "ordinal",
        sort: { field: "order", order: "ascending" },
        scale: { paddingInner: plot.bar.loose },
        axis: {
          title: null,
          domain: false,
          ticks: false,
          grid: false,
          labelColor: ink,
          labelFontSize: plot.font.label,
          labelLimit: plot.axis.compactLimit,
          labelPadding: plot.inset.medium,
        },
      },
      x: {
        field: "value",
        type: "quantitative",
        scale: { zero: true, nice: true },
        axis: {
          title: null,
          domain: false,
          ticks: false,
          tickCount: plot.axis.few,
          tickMinStep: 1,
          format: "d",
          grid: true,
          gridColor: rule,
          labelColor: ink,
          labelFontSize: plot.font.label,
          labelPadding: plot.inset.small,
        },
      },
      color: { field: "color", type: "nominal", scale: null, legend: null },
    },
    config: {
      ...chartConfig(theme),
      axis: {
        ...axis,
        domainColor: rule,
        tickColor: rule,
        gridColor: rule,
        labelColor: ink,
        labelFontSize: plot.font.label,
      },
    },
  };
};
