/**
 * How far each running run is, read once per latest attempt through the shared
 * attempt-metrics query, and again once a minute rather than at the live rate:
 * a scope with many running jobs must not poll every one every few seconds.
 */

import { useQueries } from "@tanstack/react-query";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { type TaskProgress, taskProgress } from "@/app/renderers/run/taskProgress";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "@/app/state/attemptMetricsQuery";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";

const REFRESH_MS = 60_000;

/** The task a run is at: the last one in its samples that is not complete. */
const currentOf = (read: MetricsRead | undefined): TaskProgress | null =>
  [...taskProgress(read?.records).values()].filter((task) => task.fraction < 1).at(-1) ?? null;

const combineProgress = (results: readonly { data?: MetricsRead }[]): (TaskProgress | null)[] =>
  results.map((result) => currentOf(result.data));

/** The task each of the running runs is at; null where a run reports no total. */
export const useRunningProgress = (running: readonly RunFacts[]): (TaskProgress | null)[] => {
  const readerIds = useMetricReaderIds();
  return useQueries({
    queries: running.map(({ run }) => ({
      ...attemptMetricsQueryOptions(
        {
          projectId: run.projectId,
          experimentId: run.experimentId,
          runId: run.id,
          executionId: run.executionHistory.at(-1)?.executionId ?? "",
        },
        readerIds,
      ),
      staleTime: REFRESH_MS,
      refetchInterval: REFRESH_MS,
    })),
    combine: combineProgress,
  });
};
