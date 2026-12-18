/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { RunStatus } from './RunStatus';
/**
 * One physical attempt that realizes a logical Run.
 */
export type WorkspaceExecutionRow = {
    executionId: string;
    runId: string;
    mode: string;
    status: string;
    displayStatus?: (RunStatus | null);
    createdAt: string;
    startedAt?: (string | null);
    finishedAt?: (string | null);
    errorMessage?: (string | null);
    outcomeReason?: (string | null);
    durationSeconds?: (number | null);
    basedOnExecutionId?: (string | null);
    schedulerJobId?: (string | null);
    backend?: (string | null);
    backendMetadata?: Record<string, string>;
    lastActivityAt?: (string | null);
};

