/** The axes one panel draws, from its rows and the chosen style. Pure. */

import { yRange } from "./axis-range";
import type { PanelModel } from "./figure-model";
import { axisLabelExpr, logAxis, type MolplotStyle, type PanelRow, showsRaw } from "./panel-data";
import type { SeriesSpecOptions } from "./panel-spec";

/** Ranges several charts share. */
export interface PanelAxes {
  x?: readonly [number, number];
  y?: readonly [number, number];
}

/** Room beside the first and last measurement, as a share of the x span: a dot is not cut in half. */
const DOT_MARGIN = 0.03;

const xExtent = (rows: readonly PanelRow[]): [number, number] | undefined => {
  const xs = rows.map((row) => row.x).filter(Number.isFinite);
  if (xs.length === 0) return undefined;
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  const margin = rows.some((row) => row.dot) ? (hi - lo || Math.abs(hi) || 1) * DOT_MARGIN : 0;
  return [lo - margin, hi + margin];
};

/** The values the y range must hold: what is drawn, the raw trace included. */
const drawnValues = (rows: readonly PanelRow[], raw: boolean) =>
  raw ? rows.flatMap((row) => [row, { ...row, y: row.raw }]) : rows;

export const panelOptions = (
  panel: PanelModel,
  style: MolplotStyle,
  rows: readonly PanelRow[],
  axes: PanelAxes = {},
): SeriesSpecOptions => {
  const log = logAxis(style, panel);
  const raw = showsRaw(style, panel);
  const range = yRange(
    axes.y ? axes.y.map((y, x) => ({ x, y, dot: true })) : drawnValues(rows, raw),
    log,
  );
  const xDomain = axes.x ?? xExtent(rows);
  // Automatic numbers read as one axis; a chosen notation applies to each tick.
  const yLabels = (style.notation === "auto" && range?.labels) || axisLabelExpr(style);
  return {
    time: style.x === "time" && !panel.x,
    log,
    yLabels,
    raw,
    ...(panel.x ? { xTitle: panel.x } : {}),
    ...(xDomain ? { xDomain } : {}),
    ...(range ? { yDomain: range.domain } : {}),
    ...(range?.ticks ? { yValues: range.ticks } : {}),
  };
};
