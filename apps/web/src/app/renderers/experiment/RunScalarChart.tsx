/** One scalar result of the plotted runs against a parameter; a point opens its run. */

import { type JSX, useMemo } from "react";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import type { ScalarPlot } from "@/app/renderers/experiment/experimentExploreModel";
import { runScalarSpec, SCALAR_HEIGHT, scalarAxis } from "@/app/renderers/experiment/runScalarSpec";

export const RunScalarChart = ({
  plot,
  label,
  onPick,
}: {
  plot: ScalarPlot;
  label: string;
  onPick: (runId: string) => void;
}): JSX.Element => {
  const axis = useMemo(() => scalarAxis(plot.points, plot.labels), [plot]);
  const data = useMemo(() => ({ points: plot.points }), [plot.points]);
  return (
    <OverviewChart
      label={label}
      spec={(palette) => runScalarSpec(palette, axis)}
      specKey={`scalar:${axis.labels.join(",")}:${axis.log}:${axis.domain.join(",")}`}
      data={data}
      height={SCALAR_HEIGHT + 24}
      onPick={onPick}
    />
  );
};
