import { plot } from "@/lib/chart-tokens";

// ─────────────────────────────────────────────────────────────────────────────
// Specs for the instrument strip faces: the success dial, the unit meter and
// the duration range. Each reads one named dataset and shares the hover/pick
// grammar in `common.ts`. Pure: no React, no DOM.
// ─────────────────────────────────────────────────────────────────────────────

import { durationExpr } from "@/lib/format";
import type { VegaLiteSpec } from "@/plugins/molplot";
import { asSpec, baseConfig, emphasis, hoverParam, type OverviewPalette, tooltip } from "./common";

// ── Dial ─────────────────────────────────────────────────────────────────────

export const DIAL = plot.dial;

const SWEEP = 2 * Math.PI;
const START = 0;
const GAP = plot.arcGap;

export interface DialShare {
  key: string;
  count: number;
  color: string;
  tip: string;
}

/** Track, quarter ticks, then one arc per non-empty share — completed first, from the dial's zero. */
export const dialRows = (shares: readonly DialShare[]): Record<string, unknown>[] => {
  const total = shares.reduce((sum, share) => sum + share.count, 0);
  const present = shares.filter((share) => share.count > 0);
  const usable = SWEEP - GAP * Math.max(0, present.length - 1);
  const rows: Record<string, unknown>[] = [
    {
      key: "track",
      layer: "track",
      theta: START,
      theta2: START + SWEEP,
      r0: DIAL.inner,
      r1: DIAL.outer,
      color: null,
      tip: "",
    },
    ...[0, 0.25, 0.5, 0.75, 1].map((tick) => {
      const at = START + tick * SWEEP;
      return {
        key: `tick-${tick}`,
        layer: "tick",
        theta: at - plot.ticks.angle,
        theta2: at + plot.ticks.angle,
        r0: DIAL.outer + plot.ticks.offset,
        r1: DIAL.outer + (tick === 0.5 ? plot.ticks.major : plot.ticks.minor),
        color: null,
        tip: "",
      };
    }),
  ];
  if (total === 0) return rows;
  let cursor = START;
  present.forEach((share, index) => {
    const span = (share.count / total) * usable;
    rows.push({
      key: share.key,
      layer: "segment",
      theta: cursor,
      theta2: cursor + Math.max(span, plot.ticks.minimumAngle),
      r0: DIAL.inner,
      r1: DIAL.outer,
      color: share.color,
      tip: share.tip,
    });
    cursor += span + (index < present.length - 1 ? GAP : 0);
  });
  return rows;
};

const arcEncoding = {
  theta: { field: "theta", type: "quantitative", scale: null },
  theta2: { field: "theta2" },
  radius: { field: "r1", type: "quantitative", scale: null },
  radius2: { field: "r0" },
  x: { value: DIAL.cx },
  y: { value: DIAL.cy },
  color: { field: "color", type: "nominal", scale: null, legend: null },
} as const;

export const dialSpec = (p: OverviewPalette): VegaLiteSpec =>
  asSpec({
    width: DIAL.width,
    height: DIAL.height,
    autosize: { type: "none" },
    padding: 0,
    data: { name: "dial" },
    layer: [
      {
        transform: [{ filter: "datum.layer !== 'segment'" }],
        mark: { type: "arc", cursor: "default" },
        encoding: {
          ...arcEncoding,
          color: { condition: { test: "datum.layer === 'tick'", value: p.muted }, value: p.rule },
        },
      },
      {
        transform: [{ filter: "datum.layer === 'segment'" }],
        params: [hoverParam],
        mark: { type: "arc", cursor: "pointer" },
        encoding: { ...arcEncoding, opacity: emphasis, tooltip },
      },
    ],
    config: baseConfig(p),
  });

// ── Unit meter ───────────────────────────────────────────────────────────────

/** Width of one mark's column, mark plus gutter, in px. */
export const UNIT_STEP = plot.meter.step;
export const UNIT_HEIGHT = plot.meter.height;

export interface UnitRow {
  key: string;
  order: number;
  /** 0..1 filled share; 1 for a mark that is simply present. */
  level: number;
  levelled: boolean;
  outline: boolean;
  color: string;
  tip: string;
}

const unitX = {
  field: "order",
  type: "ordinal",
  axis: null,
  scale: { paddingInner: plot.bar.inner, paddingOuter: 0 },
} as const;
const unitY = { type: "quantitative", scale: { domain: [0, 1] }, axis: null } as const;

export const unitSpec = (p: OverviewPalette, reference: number | null): VegaLiteSpec =>
  asSpec({
    height: UNIT_HEIGHT,
    autosize: { type: "fit", contains: "padding" },
    padding: 0,
    data: { name: "units" },
    layer: [
      {
        transform: [{ filter: "datum.levelled" }],
        mark: {
          type: "bar",
          cornerRadius: plot.fineRadius,
          cursor: "default",
          color: p.rule,
          opacity: plot.opacity.secondary,
        },
        encoding: { x: unitX, y: { ...unitY, datum: 1 }, y2: { datum: 0 } },
      },
      {
        params: [hoverParam],
        mark: { type: "bar", cornerRadius: plot.fineRadius, strokeWidth: plot.line.fine },
        encoding: {
          x: unitX,
          y: { ...unitY, field: "level" },
          y2: { datum: 0 },
          fill: {
            condition: { test: "datum.outline", value: p.ground },
            field: "color",
            type: "nominal",
            scale: null,
            legend: null,
          },
          stroke: { field: "color", type: "nominal", scale: null, legend: null },
          opacity: emphasis,
          tooltip,
        },
      },
      ...(reference === null
        ? []
        : [
            {
              data: { values: [{}] },
              mark: {
                type: "rule",
                strokeDash: plot.dash.short,
                strokeWidth: plot.line.thin,
                color: p.ink,
              },
              encoding: { y: { ...unitY, datum: reference } },
            },
          ]),
    ],
    config: baseConfig(p),
  });

// ── Duration range ───────────────────────────────────────────────────────────

export interface DurationAxis {
  domain: [number, number];
  ticks: number[];
  log: boolean;
}

export const RANGE_HEIGHT = plot.meter.range;

export const rangeSpec = (p: OverviewPalette, axis: DurationAxis): VegaLiteSpec => {
  const x = {
    type: "quantitative",
    scale: { type: axis.log ? "log" : "linear", domain: axis.domain, nice: false, zero: false },
    axis: {
      values: axis.ticks,
      labelExpr: durationExpr("datum.value"),
      grid: false,
      domain: false,
      ticks: false,
      labelPadding: plot.inset.xs,
    },
  } as const;
  return asSpec({
    height: RANGE_HEIGHT,
    autosize: { type: "fit", contains: "padding" },
    padding: { left: 0, right: 0, top: plot.inset.xs, bottom: 0 },
    data: { name: "range" },
    layer: [
      {
        data: { values: [{}] },
        mark: { type: "rule", color: p.rule, strokeWidth: plot.line.thin, cursor: "default" },
        encoding: { x: { ...x, datum: axis.domain[0] }, x2: { datum: axis.domain[1] } },
      },
      {
        transform: [{ filter: "datum.part === 'whisker'" }],
        mark: { type: "rule", color: p.muted, strokeWidth: plot.line.regular },
        encoding: { x: { ...x, field: "from" }, x2: { field: "to" }, tooltip },
      },
      {
        transform: [{ filter: "datum.part === 'box'" }],
        mark: {
          type: "bar",
          height: plot.bar.medium,
          cornerRadius: plot.mark.radius,
          color: p.accent,
          fillOpacity: plot.emphasis.range,
          stroke: p.accent,
          strokeOpacity: plot.opacity.mark,
        },
        encoding: { x: { ...x, field: "from" }, x2: { field: "to" }, tooltip },
      },
      {
        transform: [{ filter: "datum.part === 'median'" }],
        mark: {
          type: "tick",
          thickness: plot.line.bold,
          size: plot.mark.tick,
          color: p.ink,
          orient: "vertical",
        },
        encoding: { x: { ...x, field: "from" }, tooltip },
      },
    ],
    config: baseConfig(p),
  });
};
