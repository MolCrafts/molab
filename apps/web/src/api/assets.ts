import type { ManagedAssetResponse } from "@/api/generated/models/ManagedAssetResponse";
import { AssetsService } from "@/api/generated/services/AssetsService";
import { ProjectsService } from "@/api/generated/services/ProjectsService";
import type { ApiAssetResponse } from "@/app/types";
import { mountPath } from "@/lib/mount";

/** Where one asset's bytes came from, as a single cell. */
export const assetOriginText = (asset: {
  originKind?: string | null;
  runId?: string | null;
  executionId?: string | null;
  task?: string | null;
  uri?: string | null;
  location?: string | null;
  drift?: string | null;
}): string => {
  if (asset.originKind === "execution") {
    const where = [asset.runId, asset.executionId, asset.task].filter(Boolean).join(" / ");
    return where || "execution";
  }
  if (asset.originKind === "external") return `${asset.location} · ${asset.drift}`;
  if (asset.originKind === "import") return asset.uri || "import";
  return asset.originKind || "—";
};

export const projectAssetView = (asset: ManagedAssetResponse): ApiAssetResponse => ({
  id: asset.id,
  projectId: asset.projectId ?? "",
  title: asset.title,
  createdAt: asset.createdAt,
  name: asset.title,
  kind: asset.mediaType || "asset",
  path: asset.location ?? asset.file ?? "",
  updatedAt: asset.createdAt,
  scopeKind: asset.projectId ? "project" : "workspace",
  scopeIds: asset.projectId ? [asset.projectId] : [],
  extra: {
    digest: asset.digest,
    size: asset.size,
    originKind: asset.originKind,
    originProjectId: asset.originProjectId ?? null,
    originExperimentId: asset.originExperimentId ?? null,
    runId: asset.runId ?? null,
    executionId: asset.executionId ?? null,
    task: asset.task ?? null,
    uri: asset.uri ?? null,
    location: asset.location,
    drift: asset.drift,
    mediaType: asset.mediaType ?? null,
    file: asset.file,
  },
  tags: {},
  hasPreviewSidecar: false,
  ref: asset.ref,
});

export const assetsApi = {
  getAsset: async (assetId: string): Promise<ApiAssetResponse> =>
    projectAssetView(await AssetsService.getAsset(assetId)),
  downloadUrl: (assetId: string): string =>
    `${mountPath}/api/assets/${encodeURIComponent(assetId)}/download`,
  /** The asset's bytes as text, cut at `limit` characters (`partial` when cut). */
  getText: async (assetId: string, limit: number): Promise<{ text: string; partial: boolean }> => {
    const response = await fetch(assetsApi.downloadUrl(assetId), {
      credentials: "same-origin",
    });
    if (!response.ok) {
      throw new Error(`Could not read the asset (HTTP ${response.status})`);
    }
    const text = await response.text();
    return text.length > limit
      ? { text: text.slice(0, limit), partial: true }
      : { text, partial: false };
  },
  link: async (projectId: string, name: string, path: string): Promise<ApiAssetResponse> =>
    projectAssetView(await ProjectsService.linkProjectAsset(projectId, { name, path })),
  /** Import a file already in the served workspace as a project asset. */
  importFile: async (projectId: string, name: string, path: string): Promise<ApiAssetResponse> =>
    projectAssetView(await ProjectsService.importProjectAsset(projectId, { name, path })),
};
