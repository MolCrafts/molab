/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { CatalogByPathResponse } from '../models/CatalogByPathResponse';
import type { CancelablePromise } from '../core/CancelablePromise';
import { OpenAPI } from '../core/OpenAPI';
import { request as __request } from '../core/request';
export class CatalogService {
    /**
     * Catalog By Path
     * Reverse lookup: find the producer for a given workspace path.
     *
     * An absolute path outside the workspace must name a registered external asset.
     * @param path Workspace-relative or absolute path
     * @param molabSession
     * @returns CatalogByPathResponse Successful Response
     * @throws ApiError
     */
    public static catalogByPath(
        path: string,
        molabSession?: (string | null),
    ): CancelablePromise<CatalogByPathResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/catalog/by-path',
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'path': path,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Catalog By Path
     * Reverse lookup: find the producer for a given workspace path.
     *
     * An absolute path outside the workspace must name a registered external asset.
     * @param ws
     * @param path Workspace-relative or absolute path
     * @param molabSession
     * @returns CatalogByPathResponse Successful Response
     * @throws ApiError
     */
    public static catalogByPathWs(
        ws: string,
        path: string,
        molabSession?: (string | null),
    ): CancelablePromise<CatalogByPathResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/catalog/by-path',
            path: {
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'path': path,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
}
