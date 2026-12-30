/**
 * The metric series of many attempts at once, the one read every multi-run
 * view (experiment Metrics, experiment Runs, project Metrics, overviews) goes
 * through. Each attempt is read by `attemptMetricsQueryOptions`, so a run
 * page and a multi-run view share one read per attempt.
 *
 * What it adds for many attempts, each learned on a real workspace (30 cooling
 * runs, a 1.4 MB LAMMPS log each):
 *
 * - Series are built once per read, not once per read per arrival: 30 reads
 *   landing one by one were 465 rebuilds.
 * - While reads arrive, the result changes at most once a second, so every
 *   chart re-runs its dataflow a few times, not 30. Another set of attempts
 *   shows at once: the previous view's curves never linger.
 * - A read taken after its attempt finished never goes stale (the files no
 *   longer change); a read taken while it ran is refetched once it finished.
 * - Live attempts share one refresh budget: N running attempts re-read every
 *   N × 10 s each, at most every 2 minutes, about what one run page costs.
 */

import { useQueries } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "@/app/state/attemptMetricsQuery";
import { LIVE_METRICS_INTERVAL_MS } from "@/app/state/entityQueries";
import { isActiveStatus } from "@/app/status/vocabulary";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";
import { buildScalarSeries, type ScalarSeries, unitsOf } from "@/plugins/molplot/scalar-series";

/** One attempt to read, and what decides how long its read stays fresh. */
export interface AttemptRef {
  projectId: string;
  experimentId: string;
  runId: string;
  executionId: string;
  status: string | null | undefined;
  /** ISO end of the attempt; missing while it runs. */
  finishedAt: string | null | undefined;
}

/** What a read of one attempt charts. */
export interface AttemptSeries {
  series: ScalarSeries[];
  /** Metric keys in the order the attempt first wrote them. */
  order: string[];
  units: ReturnType<typeof unitsOf>;
}

/** The slowest a live attempt in a multi-run view is re-read. */
export const MAX_LIVE_INTERVAL_MS = 120_000;

/** While reads are still arriving, the result changes at most this often. */
export const SERIES_COMMIT_MS = 1000;

/**
 * How long an attempt's read stays fresh. Read after the attempt finished:
 * its files no longer change, so forever. Read while it ran: a minute while
 * it still runs, and not at all once it has finished, so the last stretch
 * the read missed is fetched.
 */
export const metricsStaleTime = (
  finishedAt: string | null | undefined,
  status: string | null | undefined,
  dataUpdatedAt: number,
): number => {
  const finished = finishedAt ? Date.parse(finishedAt) : Number.NaN;
  if (Number.isFinite(finished) && dataUpdatedAt > finished) return Number.POSITIVE_INFINITY;
  return isActiveStatus(status) ? 60_000 : 0;
};

/** The re-read interval of each of `live` running attempts drawn together. */
export const liveIntervalFor = (live: number): number =>
  Math.min(MAX_LIVE_INTERVAL_MS, LIVE_METRICS_INTERVAL_MS * Math.max(1, live));

const built = new WeakMap<MetricsRead, AttemptSeries>();

/** A read's series, built once: the read object is TanStack's, stable until refetched. */
export const seriesOfRead = (read: MetricsRead): AttemptSeries => {
  const cached = built.get(read);
  if (cached) return cached;
  const result: AttemptSeries = {
    series: buildScalarSeries(read.records),
    order: [...new Set(read.records.map((record) => record.k))],
    units: unitsOf(read.records),
  };
  built.set(read, result);
  return result;
};

/**
 * `value`, passed on at most every `ms` while `settling`, and at once when
 * settled or when `scope` (the set of attempts) changes.
 */
export const useThrottled = <T>(value: T, settling: boolean, ms: number, scope: unknown): T => {
  const [shown, setShown] = useState(value);
  const last = useRef(0);
  const shownScope = useRef(scope);
  useEffect(() => {
    const fresh = shownScope.current !== scope;
    shownScope.current = scope;
    const wait = settling && !fresh ? last.current + ms - Date.now() : 0;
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
  }, [value, settling, ms, scope]);
  // Until the effect commits, a new scope reads its own value, never the old one.
  return shownScope.current === scope ? shown : value;
};

export interface AttemptSeriesResult {
  /** Per attempt, in input order: its series, or null while unread or failed. */
  series: (AttemptSeries | null)[];
  /** Per attempt: still being read for the first time. */
  pending: boolean[];
  /** Per attempt: the read failed outright. */
  failed: boolean[];
  /** Per attempt: read, but some claimed file could not be charted (too large, a reader error). */
  unreadable: boolean[];
}

/** Module-level so TanStack re-runs it only when a read changes. */
const combine = (
  queries: readonly {
    data?: MetricsRead;
    isPending: boolean;
    isFetching: boolean;
    isError: boolean;
  }[],
): AttemptSeriesResult => ({
  series: queries.map((query) => (query.data ? seriesOfRead(query.data) : null)),
  pending: queries.map((query) => query.isPending && query.isFetching),
  failed: queries.map((query) => query.isError),
  unreadable: queries.map(
    (query) => query.data?.sources.some((source) => Boolean(source.error)) ?? false,
  ),
});

const sameItems = <T>(left: readonly T[], right: readonly T[]): boolean =>
  left.length === right.length && left.every((item, index) => item === right[index]);

const sameResult = (left: AttemptSeriesResult, right: AttemptSeriesResult): boolean =>
  sameItems(left.series, right.series) &&
  sameItems(left.pending, right.pending) &&
  sameItems(left.failed, right.failed) &&
  sameItems(left.unreadable, right.unreadable);

export const useAttemptSeries = (
  attempts: readonly AttemptRef[],
  enabled = true,
): AttemptSeriesResult => {
  const readerIds = useMetricReaderIds();
  const live = attempts.filter((attempt) => isActiveStatus(attempt.status)).length;
  const liveInterval = liveIntervalFor(live);
  const result = useQueries({
    queries: attempts.map((attempt) => ({
      ...attemptMetricsQueryOptions(
        {
          projectId: attempt.projectId,
          experimentId: attempt.experimentId,
          runId: attempt.runId,
          executionId: attempt.executionId,
        },
        readerIds,
        attempt.status,
      ),
      refetchInterval: isActiveStatus(attempt.status) ? liveInterval : (false as const),
      enabled,
      staleTime: (query: { state: { dataUpdatedAt: number } }) =>
        metricsStaleTime(attempt.finishedAt, attempt.status, query.state.dataUpdatedAt),
    })),
    combine,
  });
  const settling = result.pending.some(Boolean);
  // TanStack hands a new combine result on every query change; keep the last
  // one while its contents are the same, so the throttle sees real changes only.
  const last = useRef(result);
  if (!sameResult(last.current, result)) last.current = result;
  const stable = last.current;
  return useThrottled(stable, settling, SERIES_COMMIT_MS, attempts);
};
