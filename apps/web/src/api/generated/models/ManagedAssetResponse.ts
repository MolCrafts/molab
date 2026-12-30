/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * One registered file.
 */
export type ManagedAssetResponse = {
    id: string;
    projectId?: (string | null);
    title: string;
    createdAt: string;
    ref: string;
    mediaType?: (string | null);
    digest: string;
    size: number;
    file: (string | null);
    location?: (string | null);
    drift?: ('ok' | 'missing' | 'changed' | null);
    originKind: string;
    originProjectId?: (string | null);
    originExperimentId?: (string | null);
    runId?: (string | null);
    executionId?: (string | null);
    task?: (string | null);
    uri?: (string | null);
};

