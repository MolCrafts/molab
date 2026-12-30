/** A chart in a details pane: the metric charts' marks at the pane's height. */

import type { JSX } from "react";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { axisLabelExpr, DEFAULT_STYLE } from "@/plugins/molplot/panel-data";
import { seriesSpec } from "@/plugins/molplot/panel-spec";

export interface PaneChartRow {
  /** The line the point is on. */
  key: string;
  x: number;
  y: number;
  color: string;
  dash: string;
  /** A measurement on its own rather than a point of a curve. */
  dot: boolean;
  tip: string;
}

/** Beside a table alone, and under a line of controls. */
const HEIGHT = { full: 208, underBar: 180 };

/** Room beside the outermost dots, as a share of the x range. */
const DOT_MARGIN = 0.03;

const dotDomain = (values: readonly number[]): [number, number] => {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = (high - low || Math.abs(low) || 1) * DOT_MARGIN;
  return [low - margin, high + margin];
};

export const PaneChart = ({
  label,
  xTitle,
  xValues,
  rows,
}: {
  label: string;
  xTitle: string;
  /** Dots over these values, one without a dot included; curves fit their steps. */
  xValues?: readonly number[];
  rows: readonly PaneChartRow[];
}): JSX.Element => {
  const options = {
    time: false,
    log: false,
    yLabels: axisLabelExpr(DEFAULT_STYLE),
    raw: false,
    xTitle,
    ...(xValues ? { xDomain: dotDomain(xValues) } : {}),
  };
  return (
    <OverviewChart
      label={label}
      spec={(palette) => seriesSpec(palette, options)}
      specKey={JSON.stringify(options)}
      data={{ rows: rows.map((row) => ({ ...row })) }}
      height={xValues ? HEIGHT.underBar : HEIGHT.full}
    />
  );
};
