import { queryOptions } from "@tanstack/react-query";
import { assetsApi, projectsApi, runsApi, workspaceApi } from "@/api";
import { isActiveStatus } from "@/app/status/vocabulary";
import { mountPath } from "@/lib/mount";
import { getWorkspaceQueryScope } from "./workspaceSwitchEvents";

export const projectKeys = {
  all: ["projects"] as const,
  assets: (projectId: string) =>
    [...projectKeys.all, getWorkspaceQueryScope(), projectId, "assets"] as const,
};

export const assetKeys = {
  all: ["assets"] as const,
  detail: (assetId: string) =>
    [...assetKeys.all, getWorkspaceQueryScope(), assetId, "detail"] as const,
  text: (assetId: string, limit: number) =>
    [...assetKeys.all, getWorkspaceQueryScope(), assetId, "text", limit] as const,
};

export const runKeys = {
  all: ["runs"] as const,
  /** The workspace run inventory the project and experiment Overviews read. */
  inventory: () => [...runKeys.all, getWorkspaceQueryScope(), "inventory"] as const,
  metrics: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "metrics",
    ] as const,
  /** An attempt's file listing (the run views' files, L14). */
  files: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "files",
    ] as const,
  outputs: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "outputs",
    ] as const,
  /** One log stream of one attempt, accumulated window by window (`useExecutionLog`). */
  log: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    stream: "stdout" | "stderr" | "run",
  ) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "log",
      stream,
    ] as const,
  journal: (projectId: string, experimentId: string, runId: string, executionId: string) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "journal",
    ] as const,
  artifactContent: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    artifactId: string,
  ) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "assets",
      artifactId,
      "content",
    ] as const,
  fileText: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    path: string,
  ) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "files",
      path,
    ] as const,
  fileBlob: (
    projectId: string,
    experimentId: string,
    runId: string,
    executionId: string,
    path: string,
  ) =>
    [
      ...runKeys.all,
      getWorkspaceQueryScope(),
      projectId,
      experimentId,
      runId,
      executionId,
      "blob",
      path,
    ] as const,
};

const ARTIFACT_PREVIEW_CAP = 300_000;

/** A structure is loaded whole. Cutting one mid-record makes the parser fail. */
export const STRUCTURE_PREVIEW_CAP = 8_000_000;

/** Poll the journal while an attempt is still active. A hidden tab does not poll. */
export const journalRefetchInterval = (status: string | undefined): number | false =>
  isActiveStatus(status) ? 1500 : false;

/** How often a live attempt's metric files are re-read: a monitor appends every few minutes. */
export const LIVE_METRICS_INTERVAL_MS = 10_000;

/**
 * Re-read an attempt's metrics while it is queued or running; stop once it is
 * sealed. Every view of the same attempt shares one query key, and TanStack
 * polls at the shortest interval among them, so they all use this one.
 */
export const metricsRefetchInterval = (status: string | undefined): number | false =>
  isActiveStatus(status) ? LIVE_METRICS_INTERVAL_MS : false;

const artifactBodyText = (body: unknown): string =>
  body == null ? "" : typeof body === "string" ? body : JSON.stringify(body, null, 2);

/** Turn artifact bytes into preview text, capped at 300 000 characters. */
export const artifactPreviewText = (body: unknown): string => {
  const text = artifactBodyText(body);
  return text.length > ARTIFACT_PREVIEW_CAP ? text.slice(0, ARTIFACT_PREVIEW_CAP) : text;
};

/**
 * Structure files are not logs. A cap in the middle of a bond table is a
 * corrupt file, so this returns the whole text or refuses.
 */
export const structurePreviewText = (body: unknown): string => {
  const text = artifactBodyText(body);
  if (text.length > STRUCTURE_PREVIEW_CAP) {
    throw new Error(
      `Structure is ${text.length} characters, past the ${STRUCTURE_PREVIEW_CAP} preview limit.`,
    );
  }
  return text;
};

export const projectAssetsQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: projectKeys.assets(projectId),
    queryFn: () => projectsApi.listProjectAssets(projectId),
  });

export const assetDetailQueryOptions = (assetId: string) =>
  queryOptions({
    queryKey: assetKeys.detail(assetId),
    queryFn: () => assetsApi.getAsset(assetId),
  });

/** An asset's bytes as text, cut at `limit` (the asset preview, L08). Bytes never change. */
export const assetTextQueryOptions = (assetId: string, limit: number) =>
  queryOptions({
    queryKey: assetKeys.text(assetId, limit),
    queryFn: () => assetsApi.getText(assetId, limit),
    staleTime: Number.POSITIVE_INFINITY,
  });

/** Whole registered-asset bytes, including imports without a producing attempt. */
export const assetBytesQueryOptions = (assetId: string) =>
  queryOptions({
    queryKey: [...assetKeys.detail(assetId), "bytes"] as const,
    queryFn: async (): Promise<Uint8Array> => {
      const response = await fetch(assetsApi.downloadUrl(assetId), {
        credentials: "same-origin",
      });
      if (!response.ok) {
        throw new Error(`Could not read the asset (HTTP ${response.status})`);
      }
      return new Uint8Array(await response.arrayBuffer());
    },
    staleTime: Number.POSITIVE_INFINITY,
    structuralSharing: false,
  });

export const executionJournalQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
) =>
  queryOptions({
    queryKey: runKeys.journal(projectId, experimentId, runId, executionId),
    queryFn: async () => {
      const response = await runsApi.getRunExecution(projectId, experimentId, runId, executionId);
      return response.workflow ?? null;
    },
  });

export const artifactContentQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
  artifactId: string,
  complete = false,
) =>
  queryOptions({
    queryKey: complete
      ? ([
          ...runKeys.artifactContent(projectId, experimentId, runId, executionId, artifactId),
          "complete",
        ] as const)
      : runKeys.artifactContent(projectId, experimentId, runId, executionId, artifactId),
    queryFn: async () => {
      const body = await runsApi.getAssetContent(
        projectId,
        experimentId,
        runId,
        executionId,
        artifactId,
      );
      return complete ? structurePreviewText(body) : artifactPreviewText(body);
    },
    staleTime: Number.POSITIVE_INFINITY,
  });

export const runFileTextQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
  path: string,
  atRunRoot = false,
) =>
  queryOptions({
    queryKey: atRunRoot
      ? fileKeys.text(path)
      : runKeys.fileText(projectId, experimentId, runId, executionId, path),
    queryFn: async () => {
      if (atRunRoot) return workspaceApi.getWorkspaceFileText(path);
      const response = await runsApi.getRunFileText(
        projectId,
        experimentId,
        runId,
        executionId,
        path,
      );
      return response.content;
    },
  });

export const executionOutputsQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
) =>
  queryOptions({
    queryKey: runKeys.outputs(projectId, experimentId, runId, executionId),
    queryFn: () => runsApi.getExecutionOutputs(projectId, experimentId, runId, executionId),
  });

/**
 * Bytes of one file in an attempt, for previews text cannot show (images, PDF).
 *
 * The attempt directory comes from the server's file listing (`runDir`); the
 * client only appends the attempt-relative path the server already reported.
 */
/** An attempt's files (`runDir` + nodes), as the server lists them. */
export const runFilesQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
) =>
  queryOptions({
    queryKey: runKeys.files(projectId, experimentId, runId, executionId),
    queryFn: () => runsApi.getRunFiles(projectId, experimentId, runId, executionId),
    staleTime: 10_000,
  });

export const runFileBlobQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
  path: string,
) =>
  queryOptions({
    queryKey: runKeys.fileBlob(projectId, experimentId, runId, executionId, path),
    queryFn: async (): Promise<Blob> => {
      const listing = await runsApi.getRunFiles(projectId, experimentId, runId, executionId);
      return workspaceApi.getWorkspaceFileBlob(`${listing.runDir.replace(/\/+$/, "")}/${path}`);
    },
    staleTime: Number.POSITIVE_INFINITY,
  });

const attemptFileUrl = (runDir: string, path: string): string =>
  `${runDir.replace(/\/+$/, "")}/${path}`;

/**
 * Whole bytes of one attempt file. DCD is binary; the text route would decode
 * it as UTF-8. `download` lifts the image/PDF allow-list on the blob route.
 */
export const runFileBytesQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
  path: string,
) =>
  queryOptions({
    queryKey: [...runKeys.fileBlob(projectId, experimentId, runId, executionId, path), "bytes"],
    queryFn: async (): Promise<Uint8Array> => {
      const listing = await runsApi.getRunFiles(projectId, experimentId, runId, executionId);
      const blob = await workspaceApi.getWorkspaceFileBlob(attemptFileUrl(listing.runDir, path), {
        download: true,
      });
      return new Uint8Array(await blob.arrayBuffer());
    },
    staleTime: Number.POSITIVE_INFINITY,
    structuralSharing: false,
  });

/** Whole bytes of one registered asset. The text content client would decode a DCD. */
export const artifactBytesQueryOptions = (
  projectId: string,
  experimentId: string,
  runId: string,
  executionId: string,
  artifactId: string,
) =>
  queryOptions({
    queryKey: [
      ...runKeys.artifactContent(projectId, experimentId, runId, executionId, artifactId),
      "bytes",
    ],
    queryFn: async (): Promise<Uint8Array> => {
      const url =
        `${mountPath}/api/projects/${encodeURIComponent(projectId)}` +
        `/experiments/${encodeURIComponent(experimentId)}` +
        `/runs/${encodeURIComponent(runId)}` +
        `/executions/${encodeURIComponent(executionId)}` +
        `/assets/${encodeURIComponent(artifactId)}/content`;
      const response = await fetch(url, { credentials: "same-origin" });
      if (!response.ok) {
        throw new Error(`Could not read the asset (HTTP ${response.status})`);
      }
      return new Uint8Array(await response.arrayBuffer());
    },
    staleTime: Number.POSITIVE_INFINITY,
    structuralSharing: false,
  });

/** A workspace file's text (the Workflow view's Source of a code workflow, L06). */
export const fileKeys = {
  all: ["workspace-file"] as const,
  children: (path: string) =>
    [...fileKeys.all, getWorkspaceQueryScope(), path, "children"] as const,
  text: (path: string) => [...fileKeys.all, getWorkspaceQueryScope(), path, "text"] as const,
};

export const workspaceFileTextQueryOptions = (path: string) =>
  queryOptions({
    queryKey: fileKeys.text(path),
    queryFn: () => workspaceApi.getWorkspaceFileText(path),
    staleTime: 30_000,
  });

/** A workspace file's bytes (the image viewer, L07). */
export const workspaceFileBlobQueryOptions = (path: string) =>
  queryOptions({
    queryKey: [...fileKeys.all, getWorkspaceQueryScope(), path, "blob"] as const,
    queryFn: () => workspaceApi.getWorkspaceFileBlob(path),
    staleTime: 60_000,
  });

/** Plugin-requested binary content, without the image/PDF preview allow-list. */
export const workspaceFileBytesQueryOptions = (path: string) =>
  queryOptions({
    queryKey: [...fileKeys.all, getWorkspaceQueryScope(), path, "bytes"] as const,
    queryFn: async (): Promise<Uint8Array> => {
      const blob = await workspaceApi.getWorkspaceFileBlob(path, { download: true });
      return new Uint8Array(await blob.arrayBuffer());
    },
    staleTime: 30_000,
    structuralSharing: false,
  });
