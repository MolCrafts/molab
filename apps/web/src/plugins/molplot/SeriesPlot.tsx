import { makeStyles } from "@fluentui/react-components";
import { MetricPlot } from "@/app/components/entity/gauges/vega/OverviewChart";
import { ChartLegend, type ChartLegendProps } from "./ChartLegend";
import type { ChartData } from "./MolplotSpecChart";
import { type SeriesSpecOptions, seriesSpec } from "./panel-spec";

const useStyles = makeStyles({ plot: { position: "relative", minWidth: 0 } });

/** Project, experiment and run views supply data and axes. The plot owns presentation. */
export function SeriesPlot({
  label,
  options,
  data,
  legend,
}: {
  label: string;
  options: SeriesSpecOptions;
  data: ChartData;
  legend: ChartLegendProps["series"];
}) {
  const styles = useStyles();
  return (
    <div className={styles.plot}>
      <MetricPlot
        label={label}
        spec={(palette) => seriesSpec(palette, options)}
        specKey={JSON.stringify(options)}
        data={data}
      />
      <ChartLegend
        series={legend}
        minEntries={legend.some((entry) => entry.mark !== "line") ? 1 : 2}
      />
    </div>
  );
}
