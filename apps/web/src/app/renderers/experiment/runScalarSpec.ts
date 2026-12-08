// The Vega-Lite spec of one scalar result across runs: a point per run on the
// chosen parameter, coloured as the run is in the list, with a line through the
// runs that share every other varying value. Pure: no React, no DOM.

import type { VegaLiteSpec } from "@molcrafts/ui-vega-lite";
import {
  asSpec,
  baseConfig,
  emphasis,
  hoverParam,
  type OverviewPalette,
  tooltip,
} from "@/app/components/entity/gauges/vega/common";
import type { ScalarPoint } from "@/app/renderers/experiment/experimentExploreModel";

export const SCALAR_HEIGHT = 200;

export interface ScalarAxis {
  labels: string[];
  log: boolean;
  domain: [number, number];
  /** Every value is below 1e-2: ticks print in exponent form. */
  small: boolean;
}

/** The value axis of a set of points: log when they are positive and span decades. */
export const scalarAxis = (points: readonly ScalarPoint[], labels: string[]): ScalarAxis => {
  const ys = points.map((point) => point.y);
  const low = ys.length > 0 ? Math.min(...ys) : 0;
  const high = ys.length > 0 ? Math.max(...ys) : 1;
  const log = low > 0 && high / low > 30;
  const pad = (high - low || Math.abs(high) || 1) * 0.1;
  return {
    labels,
    log,
    domain: log ? [low / 1.6, high * 1.6] : [low - pad, high + pad],
    small: Math.max(Math.abs(low), Math.abs(high)) < 1e-2,
  };
};

export const runScalarSpec = (p: OverviewPalette, axis: ScalarAxis): VegaLiteSpec => {
  // A quantitative axis over the positions' order, labelled with the values:
  // a discrete scale would size the chart by its own step instead of the card.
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
      labelOverlap: true,
      domain: false,
      ticks: false,
      grid: true,
      gridOpacity: 0.5,
      labelPadding: 8,
    },
  } as const;
  const y = {
    field: "y",
    type: "quantitative",
    scale: { type: axis.log ? "log" : "linear", domain: axis.domain, nice: false, zero: false },
    axis: {
      labelExpr:
        axis.log || axis.small
          ? "datum.value == 0 ? '0' : format(datum.value, '.1~e')"
          : "format(datum.value, '~g')",
      tickCount: 4,
      grid: true,
      gridOpacity: 0.5,
      domain: false,
      ticks: false,
      labelPadding: 6,
    },
  } as const;
  const line = { x, y, detail: { field: "series" }, order: { field: "xOrder" } };
  return asSpec({
    height: SCALAR_HEIGHT,
    autosize: { type: "fit", contains: "padding" },
    padding: { left: 0, right: 8, top: 8, bottom: 0 },
    data: { name: "points" },
    layer: [
      {
        transform: [{ filter: "datum.lineColor == null" }],
        mark: { type: "line", strokeWidth: 1, color: p.muted, opacity: 0.55 },
        encoding: line,
      },
      {
        transform: [{ filter: "datum.lineColor != null" }],
        mark: { type: "line", strokeWidth: 1.5 },
        encoding: {
          ...line,
          color: { field: "lineColor", type: "nominal", scale: null, legend: null },
        },
      },
      {
        params: [hoverParam],
        mark: { type: "point", filled: true, size: 44 },
        encoding: {
          x,
          y,
          fill: {
            condition: { test: "datum.color == null", value: p.muted },
            field: "color",
            type: "nominal",
            scale: null,
            legend: null,
          },
          opacity: emphasis,
          tooltip,
        },
      },
    ],
    config: baseConfig(p),
  });
};
