/**
 * What the Molq run view asks the server: the attempt's record and what the
 * scheduler says of its job. Keyed under `runKeys.all`, so invalidating the
 * runs invalidates them too, and polled only while the attempt is active.
 */

import type { RunAttempt } from "@molcrafts/molab-plugin";
import { queryOptions } from "@tanstack/react-query";
import { runsApi } from "@/api";
import { journalRefetchInterval, metricsRefetchInterval, runKeys } from "@/app/state/entityQueries";
import { getWorkspaceQueryScope } from "@/app/state/workspaceSwitchEvents";

type AttemptCoords = Pick<RunAttempt, "projectId" | "experimentId" | "runId" | "executionId">;

const attemptKey = (
  { projectId, experimentId, runId, executionId }: AttemptCoords,
  what: "record" | "job",
) =>
  [
    ...runKeys.all,
    getWorkspaceQueryScope(),
    projectId,
    experimentId,
    runId,
    executionId,
    what,
  ] as const;

export const molqExecutionKey = (attempt: AttemptCoords) => attemptKey(attempt, "record");
export const molqJobKey = (attempt: AttemptCoords) => attemptKey(attempt, "job");

export const molqExecutionQueryOptions = (attempt: AttemptCoords) =>
  queryOptions({
    queryKey: molqExecutionKey(attempt),
    queryFn: () =>
      runsApi.getExecution(
        attempt.projectId,
        attempt.experimentId,
        attempt.runId,
        attempt.executionId,
      ),
    staleTime: 10_000,
    refetchInterval: (query) => journalRefetchInterval(query.state.data?.status),
  });

/** `status` is in the key: the job a sealed attempt keeps replaces the live answer. */
export const molqJobQueryOptions = (attempt: AttemptCoords, status: string | undefined) =>
  queryOptions({
    queryKey: [...molqJobKey(attempt), status],
    queryFn: () =>
      runsApi.getExecutionJob(
        attempt.projectId,
        attempt.experimentId,
        attempt.runId,
        attempt.executionId,
      ),
    retry: false,
    staleTime: 10_000,
    refetchInterval: metricsRefetchInterval(status),
  });
