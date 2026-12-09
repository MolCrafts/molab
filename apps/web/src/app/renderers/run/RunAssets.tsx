/**
 * Run Assets: two groups. Consumed — the assets the run's definition opens
 * (`inputs`). Produced — the assets the attempt on the page registered. A row
 * previews the asset; ↵ opens it.
 */

import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
import { DataTable, type DataTableColumn, TemplateCard } from "@/app/components/entity";
import { consumedAssets, producedAssets, type RunAssetRow } from "@/app/renderers/run/runAssets";
import type { AssetSummary, ExecutionRecordSummary, RunSummary } from "@/app/types";
import { formatBytes } from "@/lib/format-bytes";

const useLayoutStyles = makeStyles({
  root: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    overflow: "auto",
    boxSizing: "border-box",
    padding: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  mono: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  missing: {
    color: tokens.colorNeutralForeground3,
  },
  number: {
    fontVariantNumeric: "tabular-nums",
  },
  empty: {
    margin: "0",
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
});

export interface RunAssetsProps {
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  /** That attempt's outputs: the assets it registered. */
  outputs: ExecutionOutputsResponse | null;
  outputsError: string | null;
  /** The workspace's assets, to name the run's inputs. */
  assets: readonly AssetSummary[];
  onOpenAsset?: (assetId: string) => void;
}

const count = (rows: readonly RunAssetRow[]): string =>
  `${rows.length} ${rows.length === 1 ? "asset" : "assets"}`;

const AssetName = ({ row }: { row: RunAssetRow }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span
      className={row.missing ? mergeClasses(layoutStyles.mono, layoutStyles.missing) : undefined}
    >
      {row.name}
    </span>
  );
};

const Mono = ({ children }: { children: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={layoutStyles.mono}>{children}</span>;
};

const Size = ({ size }: { size: number | null }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={layoutStyles.number}>{size === null ? "—" : formatBytes(size)}</span>;
};

const columns = (fromHeader: string): DataTableColumn<RunAssetRow>[] => [
  { key: "asset", header: "Asset", cell: (row) => <AssetName row={row} /> },
  { key: "file", header: "File", cell: (row) => <Mono>{row.file ?? "—"}</Mono> },
  { key: "type", header: "Type", cell: (row) => row.mediaType ?? "—" },
  { key: "from", header: fromHeader, cell: (row) => row.from ?? "—" },
  { key: "size", header: "Size", align: "right", cell: (row) => <Size size={row.size} /> },
];

const CONSUMED_COLUMNS = columns("Scope");
const PRODUCED_COLUMNS = columns("Task");

export const RunAssets = ({
  run,
  attempt,
  outputs,
  outputsError,
  assets,
  onOpenAsset,
}: RunAssetsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const consumed = consumedAssets(run.inputs, assets);
  const produced = producedAssets(outputs);
  const table = (
    rows: RunAssetRow[],
    tableColumns: DataTableColumn<RunAssetRow>[],
    empty: string,
  ): JSX.Element => (
    <DataTable
      columns={tableColumns}
      data={rows}
      getRowKey={(row) => row.id}
      getRowLabel={(row) => `Open asset ${row.name}`}
      getRowPreview={(row) => (row.missing ? null : { kind: "asset", assetId: row.id })}
      onRowActivate={onOpenAsset ? (row) => onOpenAsset(row.id) : undefined}
      empty={<p className={layoutStyles.empty}>{empty}</p>}
    />
  );
  return (
    <section aria-label="Assets" className={layoutStyles.root}>
      <TemplateCard title="Consumed" readout={`${count(consumed)} the run opens`} flush>
        {table(consumed, CONSUMED_COLUMNS, "This run opens no assets.")}
      </TemplateCard>
      <TemplateCard
        title="Produced"
        readout={
          attempt ? `${count(produced)} registered by ${attempt.executionId}` : "no attempt yet"
        }
        flush
      >
        {table(
          produced,
          PRODUCED_COLUMNS,
          outputsError
            ? `The attempt's outputs could not be read: ${outputsError}`
            : !attempt
              ? "The run has no attempt yet."
              : outputs
                ? `${attempt.executionId} registered no assets.`
                : "Reading the attempt's outputs…",
        )}
      </TemplateCard>
    </section>
  );
};
