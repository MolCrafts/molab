/**
 * The metric series of several runs, read in the browser: for each run the
 * attempt's files are listed and the ones a contributed metric reader claims
 * are parsed (`attemptMetricsQueryOptions`, the read every attempt view shares,
 * keyed by the readers known when it ran).
 */

import { useQueries } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { type RunSeries, seriesAttemptOf } from "@/app/renderers/experiment/runSeriesModel";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "@/app/state/attemptMetricsQuery";
import { isActiveStatus } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";
import { buildScalarSeries, unitsOf } from "@/plugins/molplot/scalar-series";

/** Runs whose files are read at once; each costs a listing and a download per claimed file. */
export const MAX_SERIES_RUNS = 30;

/** While reads are still arriving, charts take new data at most this often. */
export const SERIES_COMMIT_MS = 1000;

/** Series built once per read: 30 reads arriving one by one no longer rebuild every run each time. */
const builtSeries = new WeakMap<MetricsRead, Pick<RunSeries, "series" | "order" | "units">>();
const seriesOfRead = (read: MetricsRead): Pick<RunSeries, "series" | "order" | "units"> => {
  const cached = builtSeries.get(read);
  if (cached) return cached;
  const built = {
    series: buildScalarSeries(read.records),
    order: [...new Set(read.records.map((record) => record.k))],
    units: unitsOf(read.records),
  };
  builtSeries.set(read, built);
  return built;
};

/**
 * `value`, passed on at most every `ms` while `settling`, and at once when
 * settled: a chart re-runs its dataflow per new value, and 30 reads landing
 * one by one were 30 redraws of every chart.
 */
const useThrottled = <T>(value: T, settling: boolean, ms: number): T => {
  const [shown, setShown] = useState(value);
  const last = useRef(0);
  useEffect(() => {
    const wait = settling ? last.current + ms - Date.now() : 0;
    if (wait <= 0) {
      last.current = Date.now();
      setShown(value);
      return;
    }
    const timer = setTimeout(() => {
      last.current = Date.now();
      setShown(value);
    }, wait);
    return () => clearTimeout(timer);
  }, [value, settling, ms]);
  return shown;
};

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
  const readerIds = useMetricReaderIds();
  const { reads, pending, failed } = useQueries({
    queries: attempts.map(({ run, executionId }) => ({
      ...attemptMetricsQueryOptions(
        { projectId: run.projectId, experimentId: run.experimentId, runId: run.id, executionId },
        readerIds,
      ),
      enabled,
      // A finished attempt's files never change: its read never goes stale.
      staleTime: isActiveStatus(run.status) ? 60_000 : Number.POSITIVE_INFINITY,
    })),
    combine: combineReads,
  });
  const runs = useMemo(
    () =>
      attempts.flatMap(({ run, label, color }, index): RunSeries[] => {
        const read = reads[index];
        if (!read) return [];
        return [{ id: run.id, label, color, ...seriesOfRead(read) }];
      }),
    [attempts, reads],
  );
  const shown = useThrottled(runs, pending > 0, SERIES_COMMIT_MS);
  return { runs: shown, pending, failed, skipped: sources.length - attempts.length };
};
