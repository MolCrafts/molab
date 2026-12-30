/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * The options of one scheduler job; an option left out is the scheduler's own choice.
 */
export type JobRequest = {
    /**
     * CPUs per task
     */
    cpus?: (number | null);
    /**
     * Memory, such as 8GB
     */
    mem?: (string | null);
    /**
     * GPUs
     */
    gpus?: (number | null);
    /**
     * GPU model
     */
    gpu_type?: (string | null);
    /**
     * Time limit, such as 12:00:00 or 12h
     */
    time?: (string | null);
    /**
     * Partition or queue
     */
    partition?: (string | null);
    /**
     * Account to charge
     */
    account?: (string | null);
    /**
     * Quality of service
     */
    qos?: (string | null);
    /**
     * Interpreter that runs the worker on the compute node
     */
    python?: (string | null);
    /**
     * Shell lines the job runs before the worker
     */
    preamble?: Array<string>;
};

