/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { JSONValue } from './JSONValue';
import type { RunResolutionResponse } from './RunResolutionResponse';
import type { RunStatus } from './RunStatus';
import type { RunStatusSummaryResponse } from './RunStatusSummaryResponse';
import type { SupersededByResponse } from './SupersededByResponse';
import type { WorkspaceExecutionRow } from './WorkspaceExecutionRow';
/**
 * Logical Run definition plus a derived summary of its Executions.
 */
export type WorkspaceRunRow = {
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
    projectName: string;
    experimentId: string;
    experimentName: string;
    definitionHash: string;
    experimentRevisionId: string;
    inputs?: Array<string>;
    targetHint?: (string | null);
    statusSummary: RunStatusSummaryResponse;
    parameters?: Record<string, JSONValue>;
    createdAt: string;
    executions?: Array<WorkspaceExecutionRow>;
};

