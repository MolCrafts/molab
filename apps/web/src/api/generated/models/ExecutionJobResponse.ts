/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * What the scheduler says of an attempt's job: now while it is open, else at its end.
 */
export type ExecutionJobResponse = {
    /**
     * queued, running, succeeded, failed, cancelled, …
     */
    state: string;
    /**
     * The scheduler's own state word
     */
    rawState?: (string | null);
    /**
     * Why the job waits or ended
     */
    reason?: (string | null);
    /**
     * out_of_memory, timeout, node_failure, preempted, …
     */
    failureReason?: (string | null);
    exitCode?: (number | null);
    submittedAt?: (string | null);
    startedAt?: (string | null);
    endedAt?: (string | null);
    estimatedStartAt?: (string | null);
    partition?: (string | null);
    account?: (string | null);
    qos?: (string | null);
    /**
     * Why the scheduler could not be asked; the state is then unknown
     */
    error?: (string | null);
};

