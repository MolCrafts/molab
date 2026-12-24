/** The assets views as data: each asset with its run and users, grouped and ordered. */

import { naturalCompare } from "@/app/renderers/experiment/runFacts";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { AssetSummary } from "@/app/types";
import { formatValue } from "@/lib/format";
import { producerOf, usersOf } from "./assetContext";
import { type AssetKind, kindOfAsset } from "./assetKinds";

/** A knowledge document that cites an asset. */
export interface AssetDoc {
  path: string;
  title: string;
}

export interface AssetRow {
  asset: AssetSummary;
  kind: AssetKind;
  run: WorkspaceRunRow | null;
  /** What tells it from others of its name: its run, else where it came from. */
  label: string;
  project: string;
  experiment: string;
  task: string;
  runs: WorkspaceRunRow[];
  docs: AssetDoc[];
}

export type AssetGroupBy = "name" | "project" | "experiment" | "run" | "task";

export interface AssetRowGroup {
  key: string;
  rows: AssetRow[];
  size: number;
  /** The newest creation time. */
  created: string;
}

interface CitationGraph {
  nodes: readonly { relPath: string; title?: string; name?: string }[];
  edges: readonly { source: string; target: string; kind: string }[];
}

const ASSET_REF = /^molab:asset\/([^/#?]+)/;

/** Asset id → the documents that cite it, each once. */
export const citedAssets = (graph: CitationGraph | undefined): Map<string, AssetDoc[]> => {
  const titles = new Map(
    graph?.nodes.map((node) => [node.relPath, node.title || node.name || node.relPath]),
  );
  const cited = new Map<string, Map<string, AssetDoc>>();
  for (const { source, target } of graph?.edges ?? []) {
    const id = ASSET_REF.exec(target)?.[1];
    if (!id) continue;
    const docs = cited.get(id) ?? new Map<string, AssetDoc>();
    docs.set(source, { path: source, title: titles.get(source) ?? source });
    cited.set(id, docs);
  }
  return new Map([...cited].map(([id, docs]) => [id, [...docs.values()]]));
};

const originLabel = (asset: AssetSummary): string => {
  const { origin } = asset;
  if (origin?.runId) return origin.runId;
  if (origin?.kind === "external") return "Linked file";
  return origin?.uri?.split("/").filter(Boolean).pop() ?? "Imported";
};

export const assetRows = (
  assets: readonly AssetSummary[],
  runs: readonly WorkspaceRunRow[],
  cited: ReadonlyMap<string, AssetDoc[]>,
  projects: readonly { id: string; name: string }[],
): AssetRow[] =>
  assets.map((asset) => {
    const run = producerOf(asset, runs);
    return {
      asset,
      kind: kindOfAsset(asset),
      run,
      label: run ? runLabel(run) : originLabel(asset),
      project: projects.find(({ id }) => id === asset.projectId)?.name ?? "",
      experiment: run ? run.experimentName || run.experimentId : "",
      task: asset.origin?.task ?? "",
      runs: usersOf(asset.id, runs),
      docs: cited.get(asset.id) ?? [],
    };
  });

/** Rows whose name, run, experiment or task holds `query`, of the picked kinds (none: all). */
export const filterRows = (
  rows: readonly AssetRow[],
  query: string,
  kinds: ReadonlySet<AssetKind>,
): AssetRow[] => {
  const needle = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (kinds.size === 0 || kinds.has(row.kind)) &&
      [row.asset.name, row.label, row.project, row.experiment, row.task].some((text) =>
        text.toLowerCase().includes(needle),
      ),
  );
};

/** Used first (documents, then runs), then by label with numbers in order. */
const usedFirst = (left: AssetRow, right: AssetRow): number =>
  right.docs.length - left.docs.length ||
  right.runs.length - left.runs.length ||
  naturalCompare(left.label, right.label) ||
  left.asset.name.localeCompare(right.asset.name);

const KEY_OF: Record<AssetGroupBy, (row: AssetRow) => string> = {
  name: (row) => row.asset.name,
  project: (row) => row.project,
  experiment: (row) => row.experiment || "Imported",
  run: (row) => row.label,
  task: (row) => row.task || "Imported",
};

export const groupRows = (rows: readonly AssetRow[], by: AssetGroupBy): AssetRowGroup[] => {
  const keys = [...new Set(rows.map(KEY_OF[by]))].sort(naturalCompare);
  return keys.map((key) => {
    const members = rows.filter((row) => KEY_OF[by](row) === key).sort(usedFirst);
    return {
      key,
      rows: members,
      size: members.reduce((sum, row) => sum + (row.asset.sizeBytes ?? 0), 0),
      created:
        members
          .map((row) => row.asset.updatedAt)
          .sort()
          .at(-1) ?? "",
    };
  });
};

/** One shared value, or how many there are: "summarize", "4 experiments". */
export const summaryOf = (values: readonly string[], plural: string): string => {
  const distinct = [...new Set(values.filter(Boolean))];
  return distinct.length > 1 ? `${distinct.length} ${plural}` : (distinct[0] ?? "");
};

const fieldText = (value: unknown): string => {
  if (typeof value === "number") return formatValue(value);
  return typeof value === "string" ? value : JSON.stringify(value);
};

const jsonObject = (text: string): [string, unknown][] | null => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? Object.entries(value)
    : null;
};

/** The top-level fields of a JSON object; null when the text is not one. */
export const jsonFields = (text: string): [string, string][] | null =>
  jsonObject(text)?.map(([key, field]) => [key, fieldText(field)]) ?? null;

/** The first `limit` numbers whose value differs between these JSON files, in file order. */
export const varyingNumbers = (texts: readonly string[], limit: number): string[] => {
  const files = texts.map((text) => new Map(jsonObject(text)));
  return [...(files[0]?.keys() ?? [])]
    .filter((key) => files.every((file) => typeof file.get(key) === "number"))
    .filter((key) => new Set(files.map((file) => file.get(key))).size > 1)
    .slice(0, limit);
};
