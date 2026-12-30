/** The picked asset under the table: where it came from, what it holds, who uses it. */

import { Button, makeStyles } from "@fluentui/react-components";
import { LinkRegular, OpenRegular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo } from "react";
import { assetsApi } from "@/api";
import { DetailPane, IconAction, Muted, PaneSection } from "@/app/components/entity/view";
import { DownloadAction } from "@/app/components/file/DownloadAction";
import { canChart, TableSection } from "@/app/components/file/TableSection";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { assetDetailQueryOptions, assetTextQueryOptions } from "@/app/state/entityQueries";
import type { AssetSummary } from "@/app/types";
import { copyText } from "@/lib/copyText";
import { ui } from "@/lib/ui-tokens";
import { AssetFacts, FieldList, MadeFrom, UsedBy } from "./AssetFacts";
import { AssetKindIcon } from "./AssetKindIcon";
import { useAssetTables } from "./AssetTables";
import { assetContext } from "./assetContext";
import { type AssetRow, jsonFields } from "./assetsModel";

const NARROW = ui.measure.narrow;

const useStyles = makeStyles({
  chart: { display: "flex", flexDirection: "column", minWidth: 0, height: ui.column.wide },
});

const Contents = ({ row }: { row: AssetRow }): JSX.Element => {
  const styles = useStyles();
  const { asset, kind } = row;
  const tables = useMemo(() => (kind === "table" ? [row] : []), [kind, row]);
  const { sources, error } = useAssetTables(tables);
  const json = useQuery({
    ...assetTextQueryOptions(asset.id, ui.preview.textBytes),
    enabled: kind === "json",
  });
  const fields = json.data ? jsonFields(json.data.text) : null;
  const failure = error ?? json.error;
  if (failure) return <Muted>Could not be read: {failure.message}</Muted>;
  if (fields) return <FieldList fields={fields} />;
  if (canChart(sources))
    return (
      <div className={styles.chart}>
        <TableSection label={asset.name} sources={sources} mode="chart" />
      </div>
    );
  if ((kind === "json" && json.isPending) || (kind === "table" && sources.length === 0))
    return <Muted>Reading…</Muted>;
  return <Muted>Open it to see what it holds.</Muted>;
};

export const AssetPane = ({
  row,
  assets,
  runs,
  onOpenAsset,
  onOpenRun,
  onOpenDoc,
  onClose,
}: {
  row: AssetRow;
  assets: readonly AssetSummary[];
  runs: readonly WorkspaceRunRow[];
  onOpenAsset: (assetId: string) => void;
  onOpenRun: (run: WorkspaceRunRow) => void;
  onOpenDoc: (path: string) => void;
  onClose: () => void;
}): JSX.Element => {
  const { asset } = row;
  const { inputs } = assetContext(asset, assets, runs);
  const detail = useQuery(assetDetailQueryOptions(asset.id));
  const digest = detail.data?.extra?.digest;
  const contents = row.kind === "table" ? "minmax(0, 2fr)" : ui.measure.field;
  return (
    <DetailPane
      title={asset.name}
      aside={
        <>
          <AssetKindIcon kind={row.kind} />
          <Muted>{row.label}</Muted>
        </>
      }
      height={ui.bottomPane.regular}
      columns={`${NARROW} ${contents} minmax(0, 1fr) minmax(0, 1fr)`}
      onClose={onClose}
      actions={
        <>
          <Button
            size="small"
            appearance="subtle"
            icon={<OpenRegular />}
            onClick={() => onOpenAsset(asset.id)}
          >
            Open
          </Button>
          <IconAction
            label="Copy reference"
            icon={LinkRegular}
            disabled={!asset.ref}
            onClick={() => copyText(asset.ref ?? "", "reference")}
          />
          <DownloadAction label="Download" href={assetsApi.downloadUrl(asset.id)} />
        </>
      }
    >
      <AssetFacts
        asset={asset}
        run={row.run}
        digest={typeof digest === "string" ? digest : null}
        onOpenRun={onOpenRun}
      />
      <PaneSection title="Contents">
        <Contents row={row} />
      </PaneSection>
      <PaneSection
        title="Made from"
        controls={inputs.length > 0 && <Muted>{inputs.length} files</Muted>}
      >
        <MadeFrom inputs={inputs} runs={runs} onOpenAsset={onOpenAsset} />
      </PaneSection>
      <PaneSection title="Used by">
        <UsedBy docs={row.docs} runs={row.runs} onOpenDoc={onOpenDoc} onOpenRun={onOpenRun} />
      </PaneSection>
    </DetailPane>
  );
};
