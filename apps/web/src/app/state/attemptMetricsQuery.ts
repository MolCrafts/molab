/**
 * The one query that reads an attempt's metrics in the browser. Every view
 * that charts or summarises an attempt (run Overview, run Metrics, the
 * attempt list, the MolPlot view, experiment Metrics) reads through it, so
 * they share one read per attempt and one answer to the reader race.
 *
 * The race: metric readers are contributed by plugins (molrs reads
 * `metrics.mlp.jsonl`) that register after the page opens. A read that ran
 * before the reader registered claims no file and caches "no metrics"; a
 * sealed attempt is never polled, so the charts stayed empty. Here the read
 * is keyed by the readers registered when it ran: a reader that arrives
 * changes the key, so the attempt is read again (even if the first read was
 * still in flight), and the read loads molrs first when it is enabled.
 */

import { queryOptions } from "@tanstack/react-query";
import {
  listMetricReaderContributions,
  useContributionGeneration,
} from "@/lib/contribution-runtime";
import { isPluginEnabled } from "@/lib/plugin-preferences";
import { type ExecutionCoords, readExecutionMetrics } from "@/plugins/molplot/read-metrics";
import { POINTS_PER_SERIES } from "@/plugins/molplot/resolution";
import { ensureInternalPlugin } from "@/plugins/runtime";
import { metricsRefetchInterval, runKeys } from "./entityQueries";

/** The ids of the metric readers registered now; re-renders when one arrives or leaves. */
export const useMetricReaderIds = (): string[] => {
  useContributionGeneration();
  return listMetricReaderContributions().map((reader) => reader.id);
};

/** Query options for one attempt's metrics, read with the readers `readerIds` names. */
export const attemptMetricsQueryOptions = (
  coords: ExecutionCoords,
  readerIds: readonly string[],
  status?: string | null,
) =>
  queryOptions({
    queryKey: [
      ...runKeys.metrics(coords.projectId, coords.experimentId, coords.runId, coords.executionId),
      "readers",
      [...readerIds],
    ],
    queryFn: async () => {
      if (isPluginEnabled("molrs")) await ensureInternalPlugin("molrs");
      return readExecutionMetrics(coords, { maxPoints: POINTS_PER_SERIES });
    },
    refetchInterval: metricsRefetchInterval(status ?? undefined),
    refetchIntervalInBackground: false,
  });
