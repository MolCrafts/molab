/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { ExecutionAttemptCreateRequest } from '../models/ExecutionAttemptCreateRequest';
import type { ExecutionCreateRequest } from '../models/ExecutionCreateRequest';
import type { ExecutionJobResponse } from '../models/ExecutionJobResponse';
import type { ExecutionOutputsResponse } from '../models/ExecutionOutputsResponse';
import type { ExecutionResponse } from '../models/ExecutionResponse';
import type { MessageResponse } from '../models/MessageResponse';
import type { RunCreateRequest } from '../models/RunCreateRequest';
import type { RunExecutionResponse } from '../models/RunExecutionResponse';
import type { RunFilesResponse } from '../models/RunFilesResponse';
import type { RunFileTextResponse } from '../models/RunFileTextResponse';
import type { RunHarvestRequest } from '../models/RunHarvestRequest';
import type { RunLogChunkResponse } from '../models/RunLogChunkResponse';
import type { RunLogsResponse } from '../models/RunLogsResponse';
import type { RunPruneRequest } from '../models/RunPruneRequest';
import type { RunPruneResponse } from '../models/RunPruneResponse';
import type { RunResponse } from '../models/RunResponse';
import type { CancelablePromise } from '../core/CancelablePromise';
import { OpenAPI } from '../core/OpenAPI';
import { request as __request } from '../core/request';
export class RunsService {
    /**
     * List Runs
     * @param projectId
     * @param experimentId
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static listRuns(
        projectId: string,
        experimentId: string,
        molabSession?: (string | null),
    ): CancelablePromise<Array<RunResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Scoped Run
     * @param projectId
     * @param experimentId
     * @param requestBody
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static createScopedRun(
        projectId: string,
        experimentId: string,
        requestBody: RunCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run
     * @param projectId
     * @param experimentId
     * @param runId
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static getRun(
        projectId: string,
        experimentId: string,
        runId: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Delete Run Route
     * Delete the run (``molab runs delete``): one ``RunDeleted`` commit.
     *
     * 409 while an attempt is active or away on a target, when the run has
     * products and ``withAssets`` is false, or when a document or another run
     * still cites it; the detail says which, and nothing is removed.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param withAssets
     * @param molabSession
     * @returns MessageResponse Successful Response
     * @throws ApiError
     */
    public static deleteRunRoute(
        projectId: string,
        experimentId: string,
        runId: string,
        withAssets: boolean = false,
        molabSession?: (string | null),
    ): CancelablePromise<MessageResponse> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'withAssets': withAssets,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Resolve Run Route
     * Mark the run's failed or interrupted latest attempt resolved (``molab runs resolve``).
     *
     * The run leaves the attention set and keeps its status. A newer failed or
     * interrupted attempt is open again. 409 when the latest attempt is
     * neither.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static resolveRunRoute(
        projectId: string,
        experimentId: string,
        runId: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/resolve',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Reopen Run Route
     * Open the run's resolved attempt again (``molab runs resolve --undo``); 409 if not resolved.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static reopenRunRoute(
        projectId: string,
        experimentId: string,
        runId: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/resolve',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Execution
     * Create one physical attempt and submit it to its compute target.
     *
     * The attempt is submitted in the same request, so a QUEUED record always
     * has a job behind it. A submission failure seals the attempt FAILED with
     * the reason, and the error is returned. When the scheduler's answer was
     * lost, the attempt stays QUEUED and the job watch finds out.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param requestBody
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static createExecution(
        projectId: string,
        experimentId: string,
        runId: string,
        requestBody: ExecutionAttemptCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Executions
     * Every attempt at this Run, oldest first (``e01``, ``e02``, …).
     *
     * The Run detail already embeds these; this is the addressable list for a
     * caller that wants the attempts alone, and the GET counterpart of the POST
     * on the same path.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static listExecutions(
        projectId: string,
        experimentId: string,
        runId: string,
        molabSession?: (string | null),
    ): CancelablePromise<Array<ExecutionResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Execution Record
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static getExecutionRecord(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Execution Job
     * What the scheduler says of the attempt's job.
     *
     * Asked now while the attempt is open; a sealed attempt answers from what
     * its record kept when the job ended. 404 for an attempt no scheduler ran.
     * A scheduler out of reach is ``error`` in the answer, not a failure.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns ExecutionJobResponse Successful Response
     * @throws ApiError
     */
    public static getExecutionJob(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionJobResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/job',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Execution Outputs
     * Separate stdio, assets this attempt registered, evidence, and working files.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns ExecutionOutputsResponse Successful Response
     * @throws ApiError
     */
    public static getExecutionOutputs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionOutputsResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/outputs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Download Asset Content
     * Stream one asset this attempt registered.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param assetId
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static downloadAssetContent(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        assetId: string,
        molabSession?: (string | null),
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/assets/{asset_id}/content',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'asset_id': assetId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Execution Logs
     * Return stdout/stderr for a specific execution attempt.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns RunLogsResponse Successful Response
     * @throws ApiError
     */
    public static getRunExecutionLogs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunLogsResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/logs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Execution Log Chunk
     * Read one log (stdout, stderr or run) incrementally: at most 256 KiB from ``offset``.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param stream
     * @param offset Byte offset to read from; pass back nextOffset.
     * @param molabSession
     * @returns RunLogChunkResponse Successful Response
     * @throws ApiError
     */
    public static getRunExecutionLogChunk(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        stream: 'stdout' | 'stderr' | 'run',
        offset?: number,
        molabSession?: (string | null),
    ): CancelablePromise<RunLogChunkResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/logs/{stream}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'stream': stream,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'offset': offset,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run File Text
     * Return the raw text content of a file under the run directory.
     *
     * Routes through ``workspace.fs`` — same path as workspace file reads —
     * so remote workspaces resolve correctly.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param path Relative path under the Execution directory
     * @param molabSession
     * @returns RunFileTextResponse Successful Response
     * @throws ApiError
     */
    public static getRunFileText(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        path: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunFileTextResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/file/text',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'path': path,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Execution
     * Return one Execution's node journal.
     *
     * The journal is owned by the workflow layer and read through
     * ``molab.workflow.read_journal``; ``status`` is the Execution record's
     * status. ``workflow`` is null while the attempt has no journal yet.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns RunExecutionResponse Successful Response
     * @throws ApiError
     */
    public static getRunExecution(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunExecutionResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/workflow',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Files
     * Return the on-disk file tree for a run, enriched with catalog metadata.
     *
     * Uses the **same** :func:`~molab.workspace.fs_tree.list_tree_children` walk
     * as workspace file listing (via ``workspace.fs``) so remote workspaces
     * activate plugins the same way as local ones. Catalog enrichment is
     * best-effort for local asset scans only.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns RunFilesResponse Successful Response
     * @throws ApiError
     */
    public static getRunFiles(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunFilesResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/files',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Cancel Execution
     * Cancel one explicit Execution.
     *
     * The intervene verb is :func:`molab.workspace.lifecycle_ops.cancel_run`,
     * the same function ``molab runs cancel`` calls. This route names one
     * execution; the CLI names the run and cancels every active attempt.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static cancelExecution(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/cancel',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Export Run
     * Stream a zip archive of the run directory (artifacts, logs, metadata).
     * @param projectId
     * @param experimentId
     * @param runId
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static exportRun(
        projectId: string,
        experimentId: string,
        runId: string,
        molabSession?: (string | null),
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/export',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Harvest Run Route
     * Harvest a terminal run into sourced Knowledge under its experiment.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param requestBody
     * @param molabSession
     * @returns string Successful Response
     * @throws ApiError
     */
    public static harvestRunRoute(
        projectId: string,
        experimentId: string,
        runId: string,
        requestBody: RunHarvestRequest,
        molabSession?: (string | null),
    ): CancelablePromise<Record<string, string>> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/harvest',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Ingest Run Metrics
     * Ingest foreign logs into the run host metrics surface (additive).
     *
     * Shares :func:`molab.plugins.metrics_ingest.project_readers.ingest_attempt`
     * with the CLI: the entry-point readers plus the project's own.
     * Skips are returned; the route does not fail the whole call when one
     * converter cannot run.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static ingestRunMetrics(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        molabSession?: (string | null),
    ): CancelablePromise<Record<string, any>> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/molplot/ingest',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Prune Run Route
     * Plan or apply an execution prune.
     *
     * The same two functions as ``molab runs prune``:
     * :func:`molab.workspace.prune.plan_execution_prune` and
     * :func:`molab.workspace.prune.apply_execution_prune`.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param requestBody
     * @param molabSession
     * @returns RunPruneResponse Successful Response
     * @throws ApiError
     */
    public static pruneRunRoute(
        projectId: string,
        experimentId: string,
        runId: string,
        requestBody: RunPruneRequest,
        molabSession?: (string | null),
    ): CancelablePromise<RunPruneResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/prune',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Run
     * Create a run in a specific project/experiment (body carries scope ids).
     *
     * ``workflow_json``, when set, is compiled first (invalid IR is 400). An
     * unbound experiment is bound as the document kind before the run is
     * created, so the run records the revision from that binding. A document
     * experiment must already carry the same normalized IR; a difference is
     * 409 (``PUT .../workflow`` first). A code experiment is 409; convert it
     * with ``PUT .../workflow`` and ``convertToDocument``. This route
     * never writes the in-process binding memo.
     * @param requestBody
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static createRun(
        requestBody: ExecutionCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/runs',
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Runs
     * @param projectId
     * @param experimentId
     * @param ws
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static listRunsWs(
        projectId: string,
        experimentId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<Array<RunResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Scoped Run
     * @param projectId
     * @param experimentId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static createScopedRunWs(
        projectId: string,
        experimentId: string,
        ws: string,
        requestBody: RunCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static getRunWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Delete Run Route
     * Delete the run (``molab runs delete``): one ``RunDeleted`` commit.
     *
     * 409 while an attempt is active or away on a target, when the run has
     * products and ``withAssets`` is false, or when a document or another run
     * still cites it; the detail says which, and nothing is removed.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param withAssets
     * @param molabSession
     * @returns MessageResponse Successful Response
     * @throws ApiError
     */
    public static deleteRunRouteWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        withAssets: boolean = false,
        molabSession?: (string | null),
    ): CancelablePromise<MessageResponse> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'withAssets': withAssets,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Resolve Run Route
     * Mark the run's failed or interrupted latest attempt resolved (``molab runs resolve``).
     *
     * The run leaves the attention set and keeps its status. A newer failed or
     * interrupted attempt is open again. 409 when the latest attempt is
     * neither.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static resolveRunRouteWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/resolve',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Reopen Run Route
     * Open the run's resolved attempt again (``molab runs resolve --undo``); 409 if not resolved.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static reopenRunRouteWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/resolve',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Execution
     * Create one physical attempt and submit it to its compute target.
     *
     * The attempt is submitted in the same request, so a QUEUED record always
     * has a job behind it. A submission failure seals the attempt FAILED with
     * the reason, and the error is returned. When the scheduler's answer was
     * lost, the attempt stays QUEUED and the job watch finds out.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static createExecutionWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        requestBody: ExecutionAttemptCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Executions
     * Every attempt at this Run, oldest first (``e01``, ``e02``, …).
     *
     * The Run detail already embeds these; this is the addressable list for a
     * caller that wants the attempts alone, and the GET counterpart of the POST
     * on the same path.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static listExecutionsWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<Array<ExecutionResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Execution Record
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static getExecutionRecordWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Execution Job
     * What the scheduler says of the attempt's job.
     *
     * Asked now while the attempt is open; a sealed attempt answers from what
     * its record kept when the job ended. 404 for an attempt no scheduler ran.
     * A scheduler out of reach is ``error`` in the answer, not a failure.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns ExecutionJobResponse Successful Response
     * @throws ApiError
     */
    public static getExecutionJobWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionJobResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/job',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Execution Outputs
     * Separate stdio, assets this attempt registered, evidence, and working files.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns ExecutionOutputsResponse Successful Response
     * @throws ApiError
     */
    public static getExecutionOutputsWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionOutputsResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/outputs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Download Asset Content
     * Stream one asset this attempt registered.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param assetId
     * @param ws
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static downloadAssetContentWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        assetId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/assets/{asset_id}/content',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'asset_id': assetId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Execution Logs
     * Return stdout/stderr for a specific execution attempt.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns RunLogsResponse Successful Response
     * @throws ApiError
     */
    public static getRunExecutionLogsWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunLogsResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/logs',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Execution Log Chunk
     * Read one log (stdout, stderr or run) incrementally: at most 256 KiB from ``offset``.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param stream
     * @param ws
     * @param offset Byte offset to read from; pass back nextOffset.
     * @param molabSession
     * @returns RunLogChunkResponse Successful Response
     * @throws ApiError
     */
    public static getRunExecutionLogChunkWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        stream: 'stdout' | 'stderr' | 'run',
        ws: string,
        offset?: number,
        molabSession?: (string | null),
    ): CancelablePromise<RunLogChunkResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/logs/{stream}',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'stream': stream,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'offset': offset,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run File Text
     * Return the raw text content of a file under the run directory.
     *
     * Routes through ``workspace.fs`` — same path as workspace file reads —
     * so remote workspaces resolve correctly.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param path Relative path under the Execution directory
     * @param molabSession
     * @returns RunFileTextResponse Successful Response
     * @throws ApiError
     */
    public static getRunFileTextWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        path: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunFileTextResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/file/text',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'path': path,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Execution
     * Return one Execution's node journal.
     *
     * The journal is owned by the workflow layer and read through
     * ``molab.workflow.read_journal``; ``status`` is the Execution record's
     * status. ``workflow`` is null while the attempt has no journal yet.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns RunExecutionResponse Successful Response
     * @throws ApiError
     */
    public static getRunExecutionWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunExecutionResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/workflow',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Run Files
     * Return the on-disk file tree for a run, enriched with catalog metadata.
     *
     * Uses the **same** :func:`~molab.workspace.fs_tree.list_tree_children` walk
     * as workspace file listing (via ``workspace.fs``) so remote workspaces
     * activate plugins the same way as local ones. Catalog enrichment is
     * best-effort for local asset scans only.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns RunFilesResponse Successful Response
     * @throws ApiError
     */
    public static getRunFilesWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<RunFilesResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/files',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Cancel Execution
     * Cancel one explicit Execution.
     *
     * The intervene verb is :func:`molab.workspace.lifecycle_ops.cancel_run`,
     * the same function ``molab runs cancel`` calls. This route names one
     * execution; the CLI names the run and cancels every active attempt.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns ExecutionResponse Successful Response
     * @throws ApiError
     */
    public static cancelExecutionWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<ExecutionResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/cancel',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Export Run
     * Stream a zip archive of the run directory (artifacts, logs, metadata).
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static exportRunWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/export',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Harvest Run Route
     * Harvest a terminal run into sourced Knowledge under its experiment.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns string Successful Response
     * @throws ApiError
     */
    public static harvestRunRouteWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        requestBody: RunHarvestRequest,
        molabSession?: (string | null),
    ): CancelablePromise<Record<string, string>> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/harvest',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Ingest Run Metrics
     * Ingest foreign logs into the run host metrics surface (additive).
     *
     * Shares :func:`molab.plugins.metrics_ingest.project_readers.ingest_attempt`
     * with the CLI: the entry-point readers plus the project's own.
     * Skips are returned; the route does not fail the whole call when one
     * converter cannot run.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param executionId
     * @param ws
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static ingestRunMetricsWs(
        projectId: string,
        experimentId: string,
        runId: string,
        executionId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<Record<string, any>> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/executions/{execution_id}/molplot/ingest',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'execution_id': executionId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Prune Run Route
     * Plan or apply an execution prune.
     *
     * The same two functions as ``molab runs prune``:
     * :func:`molab.workspace.prune.plan_execution_prune` and
     * :func:`molab.workspace.prune.apply_execution_prune`.
     * @param projectId
     * @param experimentId
     * @param runId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns RunPruneResponse Successful Response
     * @throws ApiError
     */
    public static pruneRunRouteWs(
        projectId: string,
        experimentId: string,
        runId: string,
        ws: string,
        requestBody: RunPruneRequest,
        molabSession?: (string | null),
    ): CancelablePromise<RunPruneResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/experiments/{experiment_id}/runs/{run_id}/prune',
            path: {
                'project_id': projectId,
                'experiment_id': experimentId,
                'run_id': runId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Run
     * Create a run in a specific project/experiment (body carries scope ids).
     *
     * ``workflow_json``, when set, is compiled first (invalid IR is 400). An
     * unbound experiment is bound as the document kind before the run is
     * created, so the run records the revision from that binding. A document
     * experiment must already carry the same normalized IR; a difference is
     * 409 (``PUT .../workflow`` first). A code experiment is 409; convert it
     * with ``PUT .../workflow`` and ``convertToDocument``. This route
     * never writes the in-process binding memo.
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns RunResponse Successful Response
     * @throws ApiError
     */
    public static createRunWs(
        ws: string,
        requestBody: ExecutionCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<RunResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/runs',
            path: {
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
}
