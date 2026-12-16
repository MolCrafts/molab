/**
 * The attempt's metrics on its Overview: what a live run is doing when it has
 * no workflow tasks to show. A metric with one sample is a figure (its latest
 * value, at its step); a series is a small chart whose heading carries its
 * latest value, so no number is printed twice. The read is the one the Metrics
 * tab and MolPlot share, and it follows the attempt while it is live.
 */

import { Link, makeStyles, tokens } from "@fluentui/react-components";
import { type JSX, useMemo } from "react";
import { GaugeSection, type OverviewTile, OverviewTiles } from "@/app/components/entity";
import { SeriesCard } from "@/app/renderers/run/RunMetricsPanel";
import { type MetricItem, metricItems } from "@/app/renderers/run/runMetrics";
import { formatFigure } from "@/app/renderers/run/runStory";
import { formatParameterValue } from "@/app/runs/runTitle";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";
import { PALETTE } from "@/plugins/molplot/scalar-series";

const useStyles = makeStyles({
  body: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingVerticalL,
  },
  charts: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingHorizontalL,
    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 22rem), 1fr))",
  },
});

/** Charts drawn on the Overview; the rest are one click away on Metrics. */
export const OVERVIEW_SERIES = 12;

const stepOf = (step: number | undefined): string | null =>
  step === undefined ? null : `step ${formatParameterValue("step", step)}`;

const latestPoint = (item: MetricItem) => item.series?.points.at(-1);

const figureOf = (item: MetricItem): string =>
  typeof item.value === "number" ? formatFigure(item.value) : String(item.value ?? "—");

/** The latest wall-clock stamp among the attempt's metric records, as ISO; null without one. */
export const metricsLastActivity = (read: MetricsRead | undefined): string | null => {
  let latest = Number.NEGATIVE_INFINITY;
  for (const record of read?.records ?? []) {
    const at = record.w ? Date.parse(record.w) : Number.NaN;
    if (Number.isFinite(at) && at > latest) latest = at;
  }
  return Number.isFinite(latest) ? new Date(latest).toISOString() : null;
};

/** The step of the latest record, for the Last activity caption. */
export const metricsLastStep = (read: MetricsRead | undefined): number | null => {
  let step: number | null = null;
  for (const record of read?.records ?? []) {
    if (typeof record.s === "number" && (step === null || record.s > step)) step = record.s;
  }
  return step;
};

export interface RunMetricsOverviewProps {
  read: MetricsRead | undefined;
  /** Opens the Metrics tab, where every metric can be ticked and compared. */
  onOpenMetrics?: () => void;
}

export const RunMetricsOverview = ({
  read,
  onOpenMetrics,
}: RunMetricsOverviewProps): JSX.Element | null => {
  const styles = useStyles();
  // The attempt's results are the verdict's; here only what its metric files say.
  const items = useMemo(() => metricItems(null, read?.sources ?? []), [read]);
  if (items.length === 0) return null;

  const figures: OverviewTile[] = items
    .filter((item) => !item.series)
    .map((item) => {
      const records = read?.records.filter((record) => record.k === item.metric) ?? [];
      const step = records[records.length - 1]?.s;
      return {
        key: item.id,
        label: item.label,
        value: figureOf(item),
        ...(item.unit ? { unit: item.unit } : {}),
        ...(stepOf(step) ? { caption: stepOf(step) as string } : {}),
      };
    });
  const series = items.filter((item) => item.series);
  const drawn = series.slice(0, OVERVIEW_SERIES);
  const more = series.length - drawn.length;

  return (
    <GaugeSection
      title="Metrics"
      readout={more > 0 ? `${drawn.length} of ${series.length} series` : undefined}
      control={
        onOpenMetrics ? (
          <Link as="button" onClick={onOpenMetrics}>
            Open in Metrics
          </Link>
        ) : undefined
      }
    >
      <div className={styles.body}>
        {figures.length > 0 ? <OverviewTiles label="Latest values" tiles={figures} /> : null}
        {drawn.length > 0 ? (
          <div className={styles.charts}>
            {drawn.map((item, index) => {
              const last = latestPoint(item);
              return (
                <SeriesCard
                  key={item.id}
                  item={item}
                  color={PALETTE[index % PALETTE.length] as string}
                  readout={[last ? formatFigure(last.y) : null, item.unit, stepOf(last?.step)]
                    .filter(Boolean)
                    .join(" · ")}
                />
              );
            })}
          </div>
        ) : null}
      </div>
    </GaugeSection>
  );
};
