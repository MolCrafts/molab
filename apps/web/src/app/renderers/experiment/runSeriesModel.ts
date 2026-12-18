// Metric series overlaid across runs, derived without React: which attempt of
// each run is read, which series the runs logged, and one series of every run
// as chart rows in the run's colour. The numbers are the ones a metric reader
// parsed in the browser; nothing is smoothed or resampled here.

import { normalizeStatus } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { formatSignificant, formatStep } from "@/lib/format";
import type { PanelRow } from "@/plugins/molplot/panel-data";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";

export interface RunSeries {
  id: string;
  label: string;
  color: string;
  series: readonly ScalarSeries[];
}

/** The attempt whose files are read: the latest that succeeded, else the latest. */
export const seriesAttemptOf = (run: Pick<RunSummary, "executionHistory">): string | null =>
  (
    [...run.executionHistory]
      .reverse()
      .find((attempt) => normalizeStatus(attempt.status) === "succeeded") ??
    run.executionHistory.at(-1)
  )?.executionId ?? null;

/** Every series key the runs logged, with how many of them logged it; most shared first. */
export const seriesKeys = (runs: readonly RunSeries[]): { key: string; runs: number }[] => {
  const counts = new Map<string, number>();
  for (const run of runs) {
    for (const series of run.series) {
      // A single point is a scalar, not a curve.
      if (series.points.length > 1) counts.set(series.key, (counts.get(series.key) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([key, count]) => ({ key, runs: count }))
    .sort((left, right) => right.runs - left.runs || left.key.localeCompare(right.key));
};

/** One series of every run that logged it, as rows of the series chart. */
export const seriesRows = (runs: readonly RunSeries[], key: string): PanelRow[] =>
  runs.flatMap((run) => {
    const series = run.series.find((entry) => entry.key === key);
    if (!series) return [];
    return series.points.map((point) => ({
      key: run.id,
      label: run.label,
      x: point.step,
      raw: point.y,
      y: point.y,
      color: run.color,
      dash: "0",
      tip: `${run.label} · step ${formatStep(point.step)} · ${formatSignificant(point.y)}`,
      lo: null,
      hi: null,
      dot: false,
    }));
  });
