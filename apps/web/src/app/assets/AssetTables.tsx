/** Delimited assets of one name on one plot: one line per run, or one file's rows. */

import { makeStyles } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQueries } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { DetailPane, Muted } from "@/app/components/entity/view";
import {
  canChart,
  type TableMode,
  TableModeToggle,
  TableSection,
} from "@/app/components/file/TableSection";
import type { TableSource } from "@/app/components/file/tableChart";
import { assetTextQueryOptions } from "@/app/state/entityQueries";
import { WorkbenchOperationState } from "@/components/workbench";
import { ui } from "@/lib/ui-tokens";
import { assetFileName } from "./assetKinds";
import type { AssetRow } from "./assetsModel";
import { parseTablePreview } from "./tablePreview";

/** More lines than this tell nothing apart. */
const MAX_LINES = 30;

const useStyles = makeStyles({
  plot: { display: "flex", flexDirection: "column", minWidth: 0, height: ui.measure.small },
});

const combine = (
  reads: readonly { data?: { text: string; partial: boolean }; error: Error | null }[],
) => ({
  texts: reads.map((read) => read.data),
  error: reads.find((read) => read.error)?.error ?? null,
});

/** The parsed tables of delimited assets, labelled by run; those not read yet are left out. */
export const useAssetTables = (
  rows: readonly AssetRow[],
): { sources: TableSource[]; loading: boolean; error: Error | null } => {
  const { texts, error } = useQueries({
    queries: rows.map((row) => assetTextQueryOptions(row.asset.id, ui.preview.textBytes)),
    combine,
  });
  const sources = useMemo(
    () =>
      rows.flatMap(({ asset, label }, index) => {
        const read = texts[index];
        return read
          ? [
              {
                key: asset.id,
                label,
                table: parseTablePreview(
                  read.text,
                  assetFileName(asset),
                  ui.preview.logLines,
                  read.partial,
                ),
              },
            ]
          : [];
      }),
    [rows, texts],
  );
  return { sources, loading: sources.length < rows.length && !error, error };
};

export const ComparePane = ({
  name,
  rows,
  onClose,
}: {
  name: string;
  rows: readonly AssetRow[];
  onClose: () => void;
}): JSX.Element => {
  const styles = useStyles();
  const [mode, setMode] = useState<TableMode>("chart");
  const compared = useMemo(() => rows.slice(0, MAX_LINES), [rows]);
  const { sources, loading, error } = useAssetTables(compared);
  const charts = canChart(sources);
  return (
    <DetailPane
      title={name}
      aside={
        <Muted>
          {rows.length > MAX_LINES
            ? `First ${MAX_LINES} of ${rows.length} files`
            : `${rows.length} files`}
        </Muted>
      }
      actions={charts && <TableModeToggle mode={mode} onChange={setMode} />}
      onClose={onClose}
    >
      <div className={styles.plot}>
        {error ? (
          <ErrorBar sentence={`Could not read every ${name}.`} detail={error.message} />
        ) : loading ? (
          <WorkbenchOperationState kind="loading" title={`Reading ${name}`} />
        ) : (
          <TableSection label={name} sources={sources} mode={charts ? mode : "table"} />
        )}
      </div>
    </DetailPane>
  );
};
