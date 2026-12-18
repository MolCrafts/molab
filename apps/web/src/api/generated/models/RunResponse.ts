/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { ExecutionResponse } from './ExecutionResponse';
import type { RunResolutionResponse } from './RunResolutionResponse';
import type { RunStatus } from './RunStatus';
import type { RunStatusSummaryResponse } from './RunStatusSummaryResponse';
import type { SupersededByResponse } from './SupersededByResponse';
import type { WorkflowSnapshotResponse } from './WorkflowSnapshotResponse';
export type RunResponse = {
    /**
     * The latest attempt's status as a person reads it (pending without one); a failed attempt molab lost contact with reads interrupted.
     */
    displayStatus: RunStatus;
    /**
     * open while the latest attempt is failed or interrupted and nobody resolved it; resolved once someone did; null for any other run.
     */
    attention?: ('open' | 'resolved' | null);
    resolution?: (RunResolutionResponse | null);
    supersededBy?: (SupersededByResponse | null);
    id: string;
    name: string;
    path: string;
    projectId: string;
    experimentId: string;
    definitionHash: string;
    experimentRevisionId: string;
    inputs?: Array<string>;
    statusSummary: RunStatusSummaryResponse;
    created: string;
    finished?: (string | null);
    parameters?: Record<string, any>;
    workflow?: (WorkflowSnapshotResponse | null);
    workflowSource?: (string | null);
    executions?: Array<ExecutionResponse>;
    target?: (string | null);
    ref: string;
};

