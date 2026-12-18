/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { AssetImportRequest } from '../models/AssetImportRequest';
import type { AssetLinkRequest } from '../models/AssetLinkRequest';
import type { ManagedAssetResponse } from '../models/ManagedAssetResponse';
import type { MessageResponse } from '../models/MessageResponse';
import type { MetricReaderAddRequest } from '../models/MetricReaderAddRequest';
import type { MetricReaderRow } from '../models/MetricReaderRow';
import type { MetricReadersResponse } from '../models/MetricReadersResponse';
import type { MetricReaderTestResponse } from '../models/MetricReaderTestResponse';
import type { MetricsViewsResponse } from '../models/MetricsViewsResponse';
import type { ProjectCreateRequest } from '../models/ProjectCreateRequest';
import type { ProjectResponse } from '../models/ProjectResponse';
import type { CancelablePromise } from '../core/CancelablePromise';
import { OpenAPI } from '../core/OpenAPI';
import { request as __request } from '../core/request';
export class ProjectsService {
    /**
     * List Projects
     * @param molabSession
     * @returns ProjectResponse Successful Response
     * @throws ApiError
     */
    public static listProjects(
        molabSession?: (string | null),
    ): CancelablePromise<Array<ProjectResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects',
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Project
     * @param requestBody
     * @param molabSession
     * @returns ProjectResponse Successful Response
     * @throws ApiError
     */
    public static createProject(
        requestBody: ProjectCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ProjectResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects',
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Project
     * @param projectId
     * @param molabSession
     * @returns ProjectResponse Successful Response
     * @throws ApiError
     */
    public static getProject(
        projectId: string,
        molabSession?: (string | null),
    ): CancelablePromise<ProjectResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Delete Project
     * @param projectId
     * @param molabSession
     * @returns MessageResponse Successful Response
     * @throws ApiError
     */
    public static deleteProject(
        projectId: string,
        molabSession?: (string | null),
    ): CancelablePromise<MessageResponse> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/projects/{project_id}',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Project Assets
     * List long-lived Project data identities.
     * @param projectId
     * @param limit
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static listProjectAssets(
        projectId: string,
        limit: number = 100,
        molabSession?: (string | null),
    ): CancelablePromise<Array<ManagedAssetResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/assets',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'limit': limit,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Import Project Asset
     * Import a workspace file as a project asset — the same verb as ``molab asset import``.
     *
     * 422 when the path is not a file inside the served directory.
     * @param projectId
     * @param requestBody
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static importProjectAsset(
        projectId: string,
        requestBody: AssetImportRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ManagedAssetResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/assets',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Link Project Asset
     * Register an external file or directory without copying it.
     * @param projectId
     * @param requestBody
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static linkProjectAsset(
        projectId: string,
        requestBody: AssetLinkRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ManagedAssetResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/assets/link',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Project Asset
     * @param projectId
     * @param assetId
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static getProjectAsset(
        projectId: string,
        assetId: string,
        molabSession?: (string | null),
    ): CancelablePromise<ManagedAssetResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/assets/{asset_id}',
            path: {
                'project_id': projectId,
                'asset_id': assetId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Download Project Asset
     * @param projectId
     * @param assetId
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static downloadProjectAsset(
        projectId: string,
        assetId: string,
        molabSession?: (string | null),
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/assets/{asset_id}/download',
            path: {
                'project_id': projectId,
                'asset_id': assetId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Project Readers
     * The built-in and project readers, each with how many files it matches here.
     *
     * The same listing as ``molab project readers ls``. A reader that does not
     * load carries its ``error``; it never fails the list.
     * @param projectId
     * @param molabSession
     * @returns MetricReadersResponse Successful Response
     * @throws ApiError
     */
    public static listProjectReaders(
        projectId: string,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReadersResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/readers',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Add Project Reader
     * Register a reader in the project record (``molab project readers add``); 422 if it does not load.
     * @param projectId
     * @param requestBody
     * @param molabSession
     * @returns MetricReaderRow Successful Response
     * @throws ApiError
     */
    public static addProjectReader(
        projectId: string,
        requestBody: MetricReaderAddRequest,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReaderRow> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/readers',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Test Unregistered Reader
     * Dry-run a reader that is not registered yet (the Add a reader form); nothing is written.
     * @param projectId
     * @param requestBody
     * @param molabSession
     * @returns MetricReaderTestResponse Successful Response
     * @throws ApiError
     */
    public static testUnregisteredReader(
        projectId: string,
        requestBody: MetricReaderAddRequest,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReaderTestResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/readers/test',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Test Project Reader
     * Dry-run a reader (project name or built-in format) on the files it matches; 404 if unknown.
     * @param projectId
     * @param name
     * @param molabSession
     * @returns MetricReaderTestResponse Successful Response
     * @throws ApiError
     */
    public static testProjectReader(
        projectId: string,
        name: string,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReaderTestResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/projects/{project_id}/readers/{name}/test',
            path: {
                'project_id': projectId,
                'name': name,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Remove Project Reader
     * Drop a reader's registration (``molab project readers remove``); 404 if unknown.
     * @param projectId
     * @param name
     * @param molabSession
     * @returns void
     * @throws ApiError
     */
    public static removeProjectReader(
        projectId: string,
        name: string,
        molabSession?: (string | null),
    ): CancelablePromise<void> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/projects/{project_id}/readers/{name}',
            path: {
                'project_id': projectId,
                'name': name,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Project Metrics Views
     * The project's saved Metrics views (``config.metrics_views``), in stored order.
     * @param projectId
     * @param molabSession
     * @returns MetricsViewsResponse Successful Response
     * @throws ApiError
     */
    public static listProjectMetricsViews(
        projectId: string,
        molabSession?: (string | null),
    ): CancelablePromise<MetricsViewsResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/projects/{project_id}/metrics-views',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Put Project Metrics Views
     * Replace the saved views (one ``ProjectConfigured`` commit); 422 on a duplicate name.
     * @param projectId
     * @param requestBody
     * @param molabSession
     * @returns MetricsViewsResponse Successful Response
     * @throws ApiError
     */
    public static putProjectMetricsViews(
        projectId: string,
        requestBody: MetricsViewsResponse,
        molabSession?: (string | null),
    ): CancelablePromise<MetricsViewsResponse> {
        return __request(OpenAPI, {
            method: 'PUT',
            url: '/api/projects/{project_id}/metrics-views',
            path: {
                'project_id': projectId,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Projects
     * @param ws
     * @param molabSession
     * @returns ProjectResponse Successful Response
     * @throws ApiError
     */
    public static listProjectsWs(
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<Array<ProjectResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects',
            path: {
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Create Project
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns ProjectResponse Successful Response
     * @throws ApiError
     */
    public static createProjectWs(
        ws: string,
        requestBody: ProjectCreateRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ProjectResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects',
            path: {
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Project
     * @param projectId
     * @param ws
     * @param molabSession
     * @returns ProjectResponse Successful Response
     * @throws ApiError
     */
    public static getProjectWs(
        projectId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<ProjectResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Delete Project
     * @param projectId
     * @param ws
     * @param molabSession
     * @returns MessageResponse Successful Response
     * @throws ApiError
     */
    public static deleteProjectWs(
        projectId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<MessageResponse> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/workspaces/{ws}/projects/{project_id}',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Project Assets
     * List long-lived Project data identities.
     * @param projectId
     * @param ws
     * @param limit
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static listProjectAssetsWs(
        projectId: string,
        ws: string,
        limit: number = 100,
        molabSession?: (string | null),
    ): CancelablePromise<Array<ManagedAssetResponse>> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/assets',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            query: {
                'limit': limit,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Import Project Asset
     * Import a workspace file as a project asset — the same verb as ``molab asset import``.
     *
     * 422 when the path is not a file inside the served directory.
     * @param projectId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static importProjectAssetWs(
        projectId: string,
        ws: string,
        requestBody: AssetImportRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ManagedAssetResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/assets',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Link Project Asset
     * Register an external file or directory without copying it.
     * @param projectId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static linkProjectAssetWs(
        projectId: string,
        ws: string,
        requestBody: AssetLinkRequest,
        molabSession?: (string | null),
    ): CancelablePromise<ManagedAssetResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/assets/link',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Get Project Asset
     * @param projectId
     * @param assetId
     * @param ws
     * @param molabSession
     * @returns ManagedAssetResponse Successful Response
     * @throws ApiError
     */
    public static getProjectAssetWs(
        projectId: string,
        assetId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<ManagedAssetResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/assets/{asset_id}',
            path: {
                'project_id': projectId,
                'asset_id': assetId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Download Project Asset
     * @param projectId
     * @param assetId
     * @param ws
     * @param molabSession
     * @returns any Successful Response
     * @throws ApiError
     */
    public static downloadProjectAssetWs(
        projectId: string,
        assetId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/assets/{asset_id}/download',
            path: {
                'project_id': projectId,
                'asset_id': assetId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Project Readers
     * The built-in and project readers, each with how many files it matches here.
     *
     * The same listing as ``molab project readers ls``. A reader that does not
     * load carries its ``error``; it never fails the list.
     * @param projectId
     * @param ws
     * @param molabSession
     * @returns MetricReadersResponse Successful Response
     * @throws ApiError
     */
    public static listProjectReadersWs(
        projectId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReadersResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/readers',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Add Project Reader
     * Register a reader in the project record (``molab project readers add``); 422 if it does not load.
     * @param projectId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns MetricReaderRow Successful Response
     * @throws ApiError
     */
    public static addProjectReaderWs(
        projectId: string,
        ws: string,
        requestBody: MetricReaderAddRequest,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReaderRow> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/readers',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Test Unregistered Reader
     * Dry-run a reader that is not registered yet (the Add a reader form); nothing is written.
     * @param projectId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns MetricReaderTestResponse Successful Response
     * @throws ApiError
     */
    public static testUnregisteredReaderWs(
        projectId: string,
        ws: string,
        requestBody: MetricReaderAddRequest,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReaderTestResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/readers/test',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Test Project Reader
     * Dry-run a reader (project name or built-in format) on the files it matches; 404 if unknown.
     * @param projectId
     * @param name
     * @param ws
     * @param molabSession
     * @returns MetricReaderTestResponse Successful Response
     * @throws ApiError
     */
    public static testProjectReaderWs(
        projectId: string,
        name: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<MetricReaderTestResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/api/workspaces/{ws}/projects/{project_id}/readers/{name}/test',
            path: {
                'project_id': projectId,
                'name': name,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Remove Project Reader
     * Drop a reader's registration (``molab project readers remove``); 404 if unknown.
     * @param projectId
     * @param name
     * @param ws
     * @param molabSession
     * @returns void
     * @throws ApiError
     */
    public static removeProjectReaderWs(
        projectId: string,
        name: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<void> {
        return __request(OpenAPI, {
            method: 'DELETE',
            url: '/api/workspaces/{ws}/projects/{project_id}/readers/{name}',
            path: {
                'project_id': projectId,
                'name': name,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * List Project Metrics Views
     * The project's saved Metrics views (``config.metrics_views``), in stored order.
     * @param projectId
     * @param ws
     * @param molabSession
     * @returns MetricsViewsResponse Successful Response
     * @throws ApiError
     */
    public static listProjectMetricsViewsWs(
        projectId: string,
        ws: string,
        molabSession?: (string | null),
    ): CancelablePromise<MetricsViewsResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/api/workspaces/{ws}/projects/{project_id}/metrics-views',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Put Project Metrics Views
     * Replace the saved views (one ``ProjectConfigured`` commit); 422 on a duplicate name.
     * @param projectId
     * @param ws
     * @param requestBody
     * @param molabSession
     * @returns MetricsViewsResponse Successful Response
     * @throws ApiError
     */
    public static putProjectMetricsViewsWs(
        projectId: string,
        ws: string,
        requestBody: MetricsViewsResponse,
        molabSession?: (string | null),
    ): CancelablePromise<MetricsViewsResponse> {
        return __request(OpenAPI, {
            method: 'PUT',
            url: '/api/workspaces/{ws}/projects/{project_id}/metrics-views',
            path: {
                'project_id': projectId,
                'ws': ws,
            },
            cookies: {
                'molab_session': molabSession,
            },
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
}
