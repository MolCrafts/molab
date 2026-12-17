/**
 * One attempt's metrics, read in the browser by the contributed metric readers.
 * The Overview, Metrics and MolPlot share this query key, so one read serves
 * them all; while the attempt is live it is re-read every few seconds.
 */

import { useQuery } from "@tanstack/react-query";
import { metricsRefetchInterval, runKeys } from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { readExecutionMetrics } from "@/plugins/molplot/read-metrics";
import { STEP_INTERVAL } from "@/plugins/molplot/resolution";

export const useAttemptMetrics = (
  run: Pick<RunSummary, "projectId" | "experimentId" | "id">,
  attempt: Pick<ExecutionRecordSummary, "executionId" | "status"> | null,
) => {
  const executionId = attempt?.executionId ?? "";
  return useQuery({
    queryKey: runKeys.metrics(run.projectId, run.experimentId, run.id, executionId),
    queryFn: () =>
      readExecutionMetrics(
        { projectId: run.projectId, experimentId: run.experimentId, runId: run.id, executionId },
        { stepInterval: STEP_INTERVAL },
      ),
    enabled: attempt !== null,
    refetchInterval: metricsRefetchInterval(attempt?.status),
    refetchIntervalInBackground: false,
  });
};
