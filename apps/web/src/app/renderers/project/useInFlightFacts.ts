/**
 * What the In flight rows say about progress (Step, steps/s): each running
 * run's latest attempt, read once through the shared attempt-metrics query
 * (the read its own Overview and Metrics use, so opening the run reads
 * nothing again). One read per running run, refreshed once a minute rather
 * than at the live-metrics rate: a project with several jobs running must not
 * poll every attempt every few seconds. A queued run has no metrics to read.
 */

import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { type MetricFacts, metricFacts } from "@/app/renderers/run/runOps";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "@/app/state/attemptMetricsQuery";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";
import { attemptsOf, type InFlightItem } from "./overviewModel";

/** How often the In flight rows re-read a running run's metrics. */
export const IN_FLIGHT_REFRESH_MS = 60_000;

const combineFacts = (results: readonly { data?: MetricsRead }[]): (MetricFacts | null)[] =>
  results.map((result) => (result.data ? metricFacts(result.data.records) : null));

/** Run id → the metric facts of its latest attempt, for the running rows of `items`. */
export const useInFlightFacts = (
  items: readonly InFlightItem[],
): ReadonlyMap<string, MetricFacts> => {
  const readerIds = useMetricReaderIds();
  const reads = useMemo(
    () =>
      items.flatMap((item) => {
        const attempt = attemptsOf(item.run).at(-1);
        return item.status === "running" && attempt
          ? [{ run: item.run, executionId: attempt.executionId }]
          : [];
      }),
    [items],
  );
  const facts = useQueries({
    queries: reads.map(({ run, executionId }) => ({
      ...attemptMetricsQueryOptions(
        { projectId: run.projectId, experimentId: run.experimentId, runId: run.id, executionId },
        readerIds,
      ),
      staleTime: IN_FLIGHT_REFRESH_MS,
      refetchInterval: IN_FLIGHT_REFRESH_MS,
    })),
    combine: combineFacts,
  });
  return useMemo(() => {
    const byRun = new Map<string, MetricFacts>();
    reads.forEach(({ run }, index) => {
      const read = facts[index];
      if (read) byRun.set(run.id, read);
    });
    return byRun;
  }, [reads, facts]);
};
