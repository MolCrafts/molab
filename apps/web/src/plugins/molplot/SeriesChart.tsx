/** One panel of series as a chart: the run, experiment and project Metrics tabs and MolPlot draw it. */

import { type JSX, useMemo } from "react";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { dataColorFor } from "@/lib/chart-tokens";
import { useUiTheme } from "@/lib/ui-theme";
import type { PanelModel } from "./figure-model";
import { type MolplotStyle, panelChartRows } from "./panel-data";
import { type PanelAxes, panelOptions } from "./panel-options";
import { seriesSpec } from "./panel-spec";

export const SeriesChart = ({
  label,
  panel,
  style,
  height,
  wide = false,
  axes,
}: {
  label: string;
  panel: PanelModel;
  style: MolplotStyle;
  height: number;
  /** Room for more x ticks. */
  wide?: boolean;
  /** Ranges several charts share; each fits its own data otherwise. */
  axes?: PanelAxes;
}): JSX.Element => {
  const mode = useUiTheme();
  // Palette colours arrive in their light form; the theme picks each job's counterpart.
  const rows = useMemo(
    () =>
      panelChartRows(panel, style).map((row) => ({ ...row, color: dataColorFor(row.color, mode) })),
    [panel, style, mode],
  );
  const data = useMemo(() => ({ rows }), [rows]);
  const options = useMemo(
    () => ({ ...panelOptions(panel, style, rows, axes), wide }),
    [panel, style, rows, axes, wide],
  );
  return (
    <OverviewChart
      label={label}
      height={height}
      spec={(palette) => seriesSpec(palette, options)}
      specKey={JSON.stringify([options, height])}
      data={data}
    />
  );
};
