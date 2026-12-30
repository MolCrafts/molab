/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { RunStatus } from './RunStatus';
/**
 * The finished rerun that redid a run needing attention (derived, never stored).
 */
export type SupersededByResponse = {
    runId: string;
    jobLabel?: (string | null);
    status: RunStatus;
};

