/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { RunStatus } from './RunStatus';
/**
 * One execution attempt of a Run.
 *
 * Mirrors :class:`molab.workspace.models.ExecutionRecord` with
 * JSON-friendly field names so the UI can render a per-attempt
 * timeline.
 */
export type ExecutionResponse = {
    id: string;
    runId: string;
    mode: string;
    status: string;
    /**
     * The status a person reads: a failed attempt whose owner molab lost contact with (the reaper's ZombieRun) reads interrupted. Always set by the server.
     */
    displayStatus?: (RunStatus | null);
    createdAt: string;
    startedAt?: (string | null);
    finishedAt?: (string | null);
    basedOnExecutionId?: (string | null);
    executor?: Record<string, any>;
    environment?: Record<string, any>;
    error?: (Record<string, any> | null);
    /**
     * Why a stopped attempt stopped (finished, goal not met); null otherwise.
     */
    outcomeReason?: (string | null);
    /**
     * Tasks a partial rerun re-executes; empty when the attempt runs every task.
     */
    selectedTasks?: Array<string>;
    /**
     * A live attempt's newest task event or metric record; null once sealed.
     */
    lastActivityAt?: (string | null);
};

