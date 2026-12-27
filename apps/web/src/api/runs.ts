import type { ExecutionAttemptCreateRequest } from "@/api/generated/models/ExecutionAttemptCreateRequest";
import type { RunCreateRequest } from "@/api/generated/models/RunCreateRequest";
import type { RunFilesResponse } from "@/api/generated/models/RunFilesResponse";
import type { RunPruneRequest } from "@/api/generated/models/RunPruneRequest";
import type { RunPruneResponse } from "@/api/generated/models/RunPruneResponse";
import { RunsService } from "@/api/generated/services/RunsService";
import { mountPath } from "@/lib/mount";

export type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
export type { RunFilesResponse } from "@/api/generated/models/RunFilesResponse";
export type { RunFileTextResponse } from "@/api/generated/models/RunFileTextResponse";
export type { RunLogChunkResponse } from "@/api/generated/models/RunLogChunkResponse";

export const runsApi = {
  /** Mark the run's failed or interrupted latest attempt resolved; the run keeps its status. */
  resolveRun: (projectId: string, experimentId: string, runId: string) =>
    RunsService.resolveRunRoute(projectId, experimentId, runId),
  /** Open a resolved run's attempt again (Undo). */
  reopenRun: (projectId: string, experimentId: string, runId: string) =>
    RunsService.reopenRunRoute(projectId, experimentId, runId),
  listRuns: (projectId: string, experimentId: string) =>
    RunsService.listRuns(projectId, experimentId),
  createScopedRun: (projectId: string, experimentId: string, data: RunCreateRequest) =>
    RunsService.createScopedRun(projectId, experimentId, data),
  getRun: (projectId: string, experimentId: string, runId: string) =>
    RunsService.getRun(projectId, experimentId, runId),
  createExecution: (
    projectId: string,
    experimentId: string,
    runId: string,
    data: ExecutionAttemptCreateRequest,
  ) => RunsService.createExecution(projectId, experimentId, runId, data),
  getExecution: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    RunsService.getExecutionRecord(projectId, experimentId, runId, executionId),
  getExecutionJob: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    RunsService.getExecutionJob(projectId, experimentId, runId, executionId),
  getExecutionOutputs: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
  ) => RunsService.getExecutionOutputs(projectId, experimentId, runId, executionId),
  getAssetContent: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    assetId: string,
  ) => RunsService.downloadAssetContent(projectId, experimentId, runId, executionId, assetId),
  getRunExecutionLogsWs: (
    ws: string,
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
  ) => RunsService.getRunExecutionLogsWs(projectId, experimentId, runId, executionId, ws),
  getRunExecutionLogs: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
  ) => RunsService.getRunExecutionLogs(projectId, experimentId, runId, executionId),
  /** One window of one log (`stdout` / `stderr` / `run`) from `offset`; pass `nextOffset` back. */
  getRunExecutionLogChunk: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    stream: "stdout" | "stderr" | "run",
    offset: number,
  ) =>
    RunsService.getRunExecutionLogChunk(
      projectId,
      experimentId,
      runId,
      executionId,
      stream,
      offset,
    ),
  getRunExecution: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    RunsService.getRunExecution(projectId, experimentId, runId, executionId),
  getRunFileText: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    path: string,
  ) => RunsService.getRunFileText(projectId, experimentId, runId, executionId, path),
  getRunFiles: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
  ): Promise<RunFilesResponse> =>
    RunsService.getRunFiles(projectId, experimentId, runId, executionId),
  /**
   * The same reads, addressed at an explicit served workspace.
   *
   * `/api/workspaces/{ws}/…` is a full mirror of the run routes, gated on a
   * valid `{ws}` — so a comparison spanning workspaces reads every run through
   * the same surface, with the workspace named rather than implied by whichever
   * one happens to be active.
   */
  getRunFilesWs: (
    ws: string,
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
  ): Promise<RunFilesResponse> =>
    RunsService.getRunFilesWs(projectId, experimentId, runId, executionId, ws),
  getRunFileTextWs: (
    ws: string,
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    path: string,
  ) => RunsService.getRunFileTextWs(projectId, experimentId, runId, executionId, ws, path),
  listExecutions: (projectId: string, experimentId: string, runId: string) =>
    RunsService.listExecutions(projectId, experimentId, runId),
  listExecutionsWs: (ws: string, projectId: string, experimentId: string, runId: string) =>
    RunsService.listExecutionsWs(projectId, experimentId, runId, ws),
  /** Delete the run (`molab runs delete`); 409 with the reason while it is active, has products or is cited. */
  deleteRun: (projectId: string, experimentId: string, runId: string, withAssets = false) =>
    RunsService.deleteRunRoute(projectId, experimentId, runId, withAssets),
  cancelExecution: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    RunsService.cancelExecution(projectId, experimentId, runId, executionId),
  prune: (
    projectId: string,
    experimentId: string,
    runId: string,
    data: RunPruneRequest,
  ): Promise<RunPruneResponse> => RunsService.pruneRunRoute(projectId, experimentId, runId, data),
  exportUrl: (projectId: string, experimentId: string, runId: string): string =>
    `${mountPath}/api/projects/${encodeURIComponent(projectId)}/experiments/${encodeURIComponent(experimentId)}/runs/${encodeURIComponent(runId)}/export`,
};
