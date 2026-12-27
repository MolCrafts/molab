/**
 * The metrics of several runs as table columns. A metric every run recorded
 * once is a result; one with a curve shows its last value. No metric ranks
 * above another: results keep the order the runs wrote them in. Pure.
 */

import { latestValue } from "@/app/renderers/experiment/experimentMetricsModel";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import { formatMetricName, formatQuantity } from "@/lib/format";

export interface MetricColumn {
  key: string;
  title: string;
  /** Recorded once by every run that has it. */
  result: boolean;
}

const lastSegment = (key: string): string => key.slice(key.lastIndexOf("/") + 1);
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const metricColumns = (runs: readonly RunSeries[]): MetricColumn[] => {
  const keys = [
    ...new Set(runs.flatMap((run) => run.order ?? run.series.map((series) => series.key))),
  ];
  const curves = new Set(
    runs.flatMap((run) => run.series.filter((s) => s.points.length > 1).map((s) => s.key)),
  );
  const results = keys.filter((key) => !curves.has(key));
  const title = (key: string): string => {
    const short = lastSegment(key);
    const alone = results.filter((other) => lastSegment(other) === short).length === 1;
    const unit = runs.map((run) => run.units?.get(key)).find(Boolean);
    const name = !curves.has(key) && alone ? short : key;
    return formatQuantity(sentence(formatMetricName(name)), unit);
  };
  return keys.map((key) => ({ key, title: title(key), result: !curves.has(key) }));
};

/** Mean of a metric's last value over the runs that have one; null when none does. */
export const meanValue = (
  runIds: readonly string[],
  series: ReadonlyMap<string, RunSeries>,
  key: string,
): number | null => {
  const values = runIds.flatMap((id) => {
    const value = latestValue(series.get(id), key);
    return value === null ? [] : [value];
  });
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
};
