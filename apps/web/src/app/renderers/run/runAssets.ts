// What a run's Assets tab lists: the assets the run opens (`inputs`, resolved
// against the workspace's assets) and the assets the attempt on the page
// registered (its outputs payload). Pure.

import type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
import type { AssetSummary } from "@/app/types";

export interface RunAssetRow {
  id: string;
  /** The asset's title; its id when the workspace no longer lists it. */
  name: string;
  /** The payload's file name, when known. */
  file: string | null;
  mediaType: string | null;
  size: number | null;
  /** Consumed: where the asset lives. Produced: the task that registered it. */
  from: string | null;
  /** An input id the workspace's assets do not resolve. */
  missing: boolean;
}

/** The assets the run consumes, in the order its definition names them. */
export const consumedAssets = (
  inputs: readonly string[] | undefined,
  assets: readonly AssetSummary[],
): RunAssetRow[] =>
  (inputs ?? []).map((id) => {
    const asset = assets.find((candidate) => candidate.id === id);
    return {
      id,
      name: asset?.name ?? id,
      file: asset?.file ?? null,
      mediaType: asset?.mediaType ?? null,
      size: asset?.sizeBytes ?? null,
      from: asset?.scopeKind ?? null,
      missing: asset === undefined,
    };
  });

/** The assets one attempt registered. */
export const producedAssets = (outputs: ExecutionOutputsResponse | null): RunAssetRow[] =>
  (outputs?.assets ?? []).map((asset) => ({
    id: asset.id,
    name: asset.title,
    file: asset.file || null,
    mediaType: asset.mediaType ?? null,
    size: asset.size,
    from: asset.task ?? null,
    missing: false,
  }));
