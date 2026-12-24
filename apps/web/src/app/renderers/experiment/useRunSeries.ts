/**
 * The metric series of several runs of one experiment: each run's charted
 * attempt (`seriesAttemptOf`) read through `useAttemptSeries`, the one
 * multi-attempt read (caching, throttling and refresh rules live there).
 */

import { useMemo } from "react";
import { type RunSeries, seriesAttemptOf } from "@/app/renderers/experiment/runSeriesModel";
import { type AttemptRef, useAttemptSeries } from "@/app/state/useAttemptSeries";
import type { RunSummary } from "@/app/types";

export {
  liveIntervalFor,
  MAX_LIVE_INTERVAL_MS,
  metricsStaleTime,
  SERIES_COMMIT_MS,
} from "@/app/state/useAttemptSeries";

/** Runs whose files are read at once; each costs a listing and a download per claimed file. */
export const MAX_SERIES_RUNS = 30;

export interface SeriesSource {
  run: RunSummary;
  label: string;
  color: string;
}

export const useRunSeries = (
  sources: readonly SeriesSource[],
  enabled: boolean,
): {
  runs: RunSeries[];
  pending: number;
  failed: number;
  unreadable: number;
  skipped: number;
} => {
  const attempts = useMemo(
    () =>
      sources.slice(0, MAX_SERIES_RUNS).flatMap((source) => {
        const executionId = seriesAttemptOf(source.run);
        if (!executionId) return [];
        const attempt = source.run.executionHistory.find(
          (entry) => entry.executionId === executionId,
        );
        const ref: AttemptRef = {
          projectId: source.run.projectId,
          experimentId: source.run.experimentId,
          runId: source.run.id,
          executionId,
          status: attempt?.status ?? source.run.status,
          finishedAt: attempt?.finishedAt,
        };
        return [{ source, ref }];
      }),
    [sources],
  );
  const refs = useMemo(() => attempts.map(({ ref }) => ref), [attempts]);
  const read = useAttemptSeries(refs, enabled);
  const runs = useMemo(
    () =>
      attempts.flatMap(({ source }, index): RunSeries[] => {
        const series = read.series[index];
        return series
          ? [{ id: source.run.id, label: source.label, color: source.color, ...series }]
          : [];
      }),
    [attempts, read.series],
  );
  const count = (flags: readonly boolean[]) => flags.filter(Boolean).length;
  return {
    runs,
    pending: count(read.pending),
    failed: count(read.failed),
    unreadable: count(read.unreadable),
    skipped: sources.length - attempts.length,
  };
};
