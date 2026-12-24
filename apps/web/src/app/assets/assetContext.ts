/**
 * An asset in its context (L08 v3): what made it and from what, who uses it.
 *
 * Every answer is read from two lists the app already loads: the asset
 * summaries (`AssetSummary.origin`) and the workspace run inventory
 * (`WorkspaceRunRow.inputs` / `parameters`). Nothing here fetches.
 */

import type { WorkspaceExecutionRow, WorkspaceRunRow } from "@/app/runs/types";
import type { AssetSummary } from "@/app/types";
import { type AssetKind, kindOfAsset } from "./assetKinds";

export interface AssetContext {
  asset: AssetSummary;
  kind: AssetKind;
  /** The run whose attempt registered it (null: an import, or a run not in the inventory). */
  producer: WorkspaceRunRow | null;
  /** The producing run's input assets that are known. */
  inputs: AssetSummary[];
  /** Runs that name this asset in their inputs. */
  usedBy: WorkspaceRunRow[];
  imported: boolean;
}

/** The run's newest attempt. */
export const latestExecution = (run: WorkspaceRunRow): WorkspaceExecutionRow | null =>
  [...run.executions].sort((left, right) => left.createdAt.localeCompare(right.createdAt)).at(-1) ??
  null;

export const isImported = (asset: AssetSummary): boolean =>
  asset.origin ? asset.origin.kind !== "execution" : false;

export const producerOf = (
  asset: AssetSummary,
  runs: readonly WorkspaceRunRow[],
): WorkspaceRunRow | null => {
  const runId = asset.origin?.runId;
  if (!runId) return null;
  return (
    runs.find(
      (run) => run.id === runId && (!asset.projectId || run.projectId === asset.projectId),
    ) ??
    runs.find((run) => run.id === runId) ??
    null
  );
};

export const usersOf = (assetId: string, runs: readonly WorkspaceRunRow[]): WorkspaceRunRow[] =>
  runs.filter((run) => run.inputs.includes(assetId));

export const assetContext = (
  asset: AssetSummary,
  assets: readonly AssetSummary[],
  runs: readonly WorkspaceRunRow[],
): AssetContext => {
  const producer = producerOf(asset, runs);
  const byId = new Map(assets.map((item) => [item.id, item]));
  return {
    asset,
    kind: kindOfAsset(asset),
    producer,
    inputs: (producer?.inputs ?? []).flatMap((id) => {
      const input = byId.get(id);
      return input ? [input] : [];
    }),
    usedBy: usersOf(asset.id, runs),
    imported: isImported(asset),
  };
};
