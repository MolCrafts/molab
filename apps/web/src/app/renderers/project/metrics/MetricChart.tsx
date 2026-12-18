/**
 * One project Metrics panel: series rows drawn by molplot's `seriesSpec`
 * (line on its ± sd band, evaluations as dots with error bars), legend inside
 * the plot top-right listing only what the plot draws. No event marks.
 */

import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { type JSX, useMemo } from "react";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { yRange } from "@/plugins/molplot/axis-range";
import { ChartLegend } from "@/plugins/molplot/ChartLegend";
import { decimateRows } from "@/plugins/molplot/decimate";
import { axisLabelExpr, DEFAULT_STYLE } from "@/plugins/molplot/panel-data";
import { seriesSpec } from "@/plugins/molplot/panel-spec";
import { type ChartLine, chartRows, legendOf, xExtent } from "./projectMetricsModel";

const useLayoutStyles = makeStyles({
  /** The plot's own box: the legend overlays its top-right corner. */
  plot: { position: "relative", minWidth: 0 },
  legend: { top: tokens.spacingVerticalXXS },
});

export interface MetricChartProps {
  label: string;
  lines: readonly ChartLine[];
  height: number;
  log: boolean;
  xTitle?: string | null;
  xPerStep?: number | null;
  unit?: string | null;
  xDomain?: readonly [number, number] | null;
  className?: string;
}

/** y ticks: "1k", "500", "1.2". */
const Y_LABELS = axisLabelExpr(DEFAULT_STYLE);

export const MetricChart = ({
  label,
  lines,
  height,
  log,
  xTitle,
  xPerStep,
  unit,
  xDomain,
  className,
}: MetricChartProps): JSX.Element => {
  const styles = useLayoutStyles();
  const rows = useMemo(
    () => decimateRows(chartRows(lines, xPerStep, unit)),
    [lines, xPerStep, unit],
  );
  const data = useMemo(() => ({ rows }), [rows]);
  const legend = useMemo(() => lines.map(legendOf), [lines]);
  const logAxis = log && rows.every((row) => row.y > 0);
  const range = yRange(rows, logAxis);
  const options = {
    height,
    time: false,
    log: logAxis,
    yLabels: range?.labels ?? Y_LABELS,
    raw: false,
    xTitle: xTitle ?? "step",
    ...((xDomain ?? xExtent(rows))
      ? { xDomain: xDomain ?? (xExtent(rows) as [number, number]) }
      : {}),
    ...(range ? { yDomain: range.domain } : {}),
    ...(range?.ticks ? { yValues: range.ticks } : {}),
  };
  return (
    <div className={mergeClasses(styles.plot, className)}>
      <OverviewChart
        label={label}
        spec={(palette) => seriesSpec(palette, options)}
        specKey={JSON.stringify(options)}
        data={data}
        height={height}
      />
      <ChartLegend
        series={legend}
        className={styles.legend}
        minEntries={legend.some((entry) => entry.mark !== "line") ? 1 : 2}
      />
    </div>
  );
};
