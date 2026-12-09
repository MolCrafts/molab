/** One metric series of every plotted run on one step axis, each line in its run's colour. */

import { type JSX, useMemo } from "react";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { type RunSeries, seriesRows } from "@/app/renderers/experiment/runSeriesModel";
import { axisLabelExpr, DEFAULT_STYLE } from "@/plugins/molplot/panel-data";
import { seriesSpec } from "@/plugins/molplot/panel-spec";

const HEIGHT = 200;
const OPTIONS = {
  height: HEIGHT,
  time: false,
  log: false,
  yLabels: axisLabelExpr(DEFAULT_STYLE),
  raw: false,
};

export const RunSeriesChart = ({
  runs,
  seriesKey,
}: {
  runs: readonly RunSeries[];
  seriesKey: string;
}): JSX.Element => {
  const data = useMemo(() => ({ rows: seriesRows(runs, seriesKey) }), [runs, seriesKey]);
  return (
    <OverviewChart
      label={`${seriesKey} of every plotted run by step`}
      spec={(palette) => seriesSpec(palette, OPTIONS)}
      specKey="run-series"
      data={data}
      height={HEIGHT}
    />
  );
};
