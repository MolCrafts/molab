/**
 * The metric series of several runs, read in the browser: for each run the
 * attempt's files are listed and the ones a contributed metric reader claims
 * are parsed (`readExecutionMetrics`). One query per attempt, under the same
 * key the run's own MolPlot view reads, so neither reads a file twice.
 */

import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { type RunSeries, seriesAttemptOf } from "@/app/renderers/experiment/runSeriesModel";
import { runKeys } from "@/app/state/entityQueries";
import type { RunSummary } from "@/app/types";
import { type MetricsRead, readExecutionMetrics } from "@/plugins/molplot/read-metrics";
import { STEP_INTERVAL } from "@/plugins/molplot/resolution";
import { buildScalarSeries, unitsOf } from "@/plugins/molplot/scalar-series";

/** Runs whose files are read at once; each costs a listing and a download per claimed file. */
export const MAX_SERIES_RUNS = 30;

/** Module-level so TanStack re-runs it only when a read changes. */
const combineReads = (
  queries: readonly {
    data?: MetricsRead;
    isPending: boolean;
    isFetching: boolean;
    isError: boolean;
  }[],
) => ({
  reads: queries.map((query) => query.data ?? null),
  pending: queries.filter((query) => query.isPending && query.isFetching).length,
  failed: queries.filter((query) => query.isError).length,
});

export interface SeriesSource {
  run: RunSummary;
  label: string;
  color: string;
}

export const useRunSeries = (
  sources: readonly SeriesSource[],
  enabled: boolean,
): { runs: RunSeries[]; pending: number; failed: number; skipped: number } => {
  const attempts = useMemo(
    () =>
      sources.slice(0, MAX_SERIES_RUNS).flatMap((source) => {
        const executionId = seriesAttemptOf(source.run);
        return executionId ? [{ ...source, executionId }] : [];
      }),
    [sources],
  );
  const { reads, pending, failed } = useQueries({
    queries: attempts.map(({ run, executionId }) => ({
      queryKey: runKeys.metrics(run.projectId, run.experimentId, run.id, executionId),
      queryFn: () =>
        readExecutionMetrics(
          { projectId: run.projectId, experimentId: run.experimentId, runId: run.id, executionId },
          { stepInterval: STEP_INTERVAL },
        ),
      enabled,
      staleTime: 60_000,
    })),
    combine: combineReads,
  });
  const runs = useMemo(
    () =>
      attempts.flatMap(({ run, label, color }, index): RunSeries[] => {
        const read = reads[index];
        if (!read) return [];
        const order = [...new Set(read.records.map((record) => record.k))];
        return [
          {
            id: run.id,
            label,
            color,
            series: buildScalarSeries(read.records),
            order,
            units: unitsOf(read.records),
          },
        ];
      }),
    [attempts, reads],
  );
  return { runs, pending, failed, skipped: sources.length - attempts.length };
};
