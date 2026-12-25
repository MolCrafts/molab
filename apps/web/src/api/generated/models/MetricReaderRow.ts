/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * One reader ingest can use in this project: a built-in entry point or the project's own.
 */
export type MetricReaderRow = {
    name: string;
    /**
     * builtin (a package's entry point) or project.
     */
    kind: string;
    source: string;
    format?: (string | null);
    patterns?: Array<string>;
    /**
     * Files in the project's attempts a pattern matches.
     */
    matched?: number;
    /**
     * Matched files the reader's sniff refused.
     */
    sniffFailed?: number;
    /**
     * Why the reader did not load.
     */
    error?: (string | null);
};

