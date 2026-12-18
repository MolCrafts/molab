import { projectAssetView } from "@/api/assets";
import type { MetricReaderAddRequest } from "@/api/generated/models/MetricReaderAddRequest";
import type { MetricsView } from "@/api/generated/models/MetricsView";
import { ProjectsService } from "@/api/generated/services/ProjectsService";
import type { ProjectCreateRequest } from "@/app/types";

export type { MetricReaderRow } from "@/api/generated/models/MetricReaderRow";
export type { MetricReaderTestResponse } from "@/api/generated/models/MetricReaderTestResponse";
export type { MetricsPanel } from "@/api/generated/models/MetricsPanel";
export type { MetricsView } from "@/api/generated/models/MetricsView";

/** Active-workspace projects (`GET/POST /api/projects`). */
export const projectsApi = {
  listProjects: () => ProjectsService.listProjects(),
  createProject: (data: ProjectCreateRequest) => ProjectsService.createProject(data),
  deleteProject: async (projectId: string): Promise<void> => {
    await ProjectsService.deleteProject(projectId);
  },
  getProject: (projectId: string) => ProjectsService.getProject(projectId),
  listProjectAssets: async (projectId: string) =>
    (await ProjectsService.listProjectAssets(projectId)).map(projectAssetView),
  /** Saved project Metrics views (`config.metrics_views`). */
  listMetricsViews: async (projectId: string): Promise<MetricsView[]> =>
    (await ProjectsService.listProjectMetricsViews(projectId)).views,
  /** Replace the saved views: one ProjectConfigured commit. */
  putMetricsViews: async (projectId: string, views: MetricsView[]): Promise<MetricsView[]> =>
    (await ProjectsService.putProjectMetricsViews(projectId, { views })).views,
  /** Built-in and project metric readers, with the files each matches. */
  listReaders: async (projectId: string) =>
    (await ProjectsService.listProjectReaders(projectId)).readers,
  addReader: (projectId: string, body: MetricReaderAddRequest) =>
    ProjectsService.addProjectReader(projectId, body),
  testReader: (projectId: string, name: string) =>
    ProjectsService.testProjectReader(projectId, name),
  /** Dry-run a reader not registered yet; nothing is written. */
  testReaderSpec: (projectId: string, body: MetricReaderAddRequest) =>
    ProjectsService.testUnregisteredReader(projectId, body),
  removeReader: async (projectId: string, name: string): Promise<void> => {
    await ProjectsService.removeProjectReader(projectId, name);
  },
};

/** Named served workspace (`GET /api/workspaces/{ws}/projects`). */
export const projectsWsApi = {
  listProjects: (workspaceKey: string) => ProjectsService.listProjectsWs(workspaceKey),
};
