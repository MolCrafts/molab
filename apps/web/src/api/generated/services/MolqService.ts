/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { DestinationsResponse } from '../models/DestinationsResponse';
import type { CancelablePromise } from '../core/CancelablePromise';
import { OpenAPI } from '../core/OpenAPI';
import { request as __request } from '../core/request';
export class MolqService {
    /**
     * List Destinations
     * List registered destinations without contacting schedulers or SSH hosts.
     * @param molabSession
     * @returns DestinationsResponse Successful Response
     * @throws ApiError
     */
    public static listDestinations(
        molabSession?: (string | null),
    ): CancelablePromise<DestinationsResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/plugins/molq/destinations',
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
}
