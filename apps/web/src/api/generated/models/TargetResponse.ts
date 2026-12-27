/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { JobRequest } from './JobRequest';
export type TargetResponse = {
    name: string;
    scratchRoot: string;
    registryId?: (string | null);
    clusterId?: (string | null);
    /**
     * What every job on this target asks for unless its submission says otherwise
     */
    job?: JobRequest;
    isRemote: boolean;
};

