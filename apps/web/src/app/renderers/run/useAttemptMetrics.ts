/**
 * One attempt's metrics, read in the browser by the contributed metric readers
 * (`attemptMetricsQueryOptions`): the Overview, Metrics and the attempt list
 * share one read; while the attempt is live it is re-read every few seconds,
 * and a reader that registers later is part of the key, so it reads again.
 */

import { useQuery } from "@tanstack/react-query";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "@/app/state/attemptMetricsQuery";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";

export const useAttemptMetrics = (
  run: Pick<RunSummary, "projectId" | "experimentId" | "id">,
  attempt: Pick<ExecutionRecordSummary, "executionId" | "status"> | null,
) => {
  const readerIds = useMetricReaderIds();
  return useQuery({
    ...attemptMetricsQueryOptions(
      {
        projectId: run.projectId,
        experimentId: run.experimentId,
        runId: run.id,
        executionId: attempt?.executionId ?? "",
      },
      readerIds,
      attempt?.status,
    ),
    enabled: attempt !== null,
  });
};
