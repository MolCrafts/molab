import { ErrorBar } from "@molcrafts/ui/react-error";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { ui } from "@/lib/ui-tokens";
/**
 * What is inside an asset (L08): the image, the first rows of a table, the
 * structure through its file-preview plugin (MolVis), text — or, when nothing
 * can draw it, what it is and how to get it.
 */

import {
  Button,
  makeStyles,
  SkeletonItem,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo } from "react";
import { assetsApi } from "@/api";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import {
  assetBytesQueryOptions,
  assetTextQueryOptions,
  STRUCTURE_PREVIEW_CAP,
} from "@/app/state/entityQueries";
import type { AssetSummary } from "@/app/types";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { filePreviewPayload, filePreviewPluginRegistry } from "@/lib/file-preview-plugins";
import { occurrences } from "@/lib/occurrences";
import { ASSET_KIND_META, type AssetKind, assetFileName } from "./assetKinds";
import { parseTablePreview } from "./tablePreview";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    height: "100%",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.spacingHorizontalS,
    padding: tokens.spacingHorizontalL,
    textAlign: "center",
  },
  text: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: tokens.spacingHorizontalS,
  },
  img: {
    maxHeight: "100%",
    maxWidth: "100%",
    objectFit: "contain",
  },
  tableContentColumn: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
  },
  table: {
    ...resultTableLayout.table,
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  thead: {
    position: "sticky",
    top: "0",
    backgroundColor: tokens.colorNeutralBackground2,
  },
  th: {
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalXS,
    textAlign: "left",
    fontWeight: tokens.fontWeightMedium,
    whiteSpace: "nowrap",
  },
  tr: {
    "&:nth-child(even)": {
      backgroundColor: tokens.colorNeutralBackground2,
    },
  },
  td: {
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalXS,
    fontFamily: tokens.fontFamilyMonospace,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  tableContentCaption: {
    flex: "none",
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  pre: {
    height: "100%",
    overflow: "auto",
    padding: tokens.spacingHorizontalM,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    whiteSpace: "pre",
    color: tokens.colorNeutralForeground1,
  },
  loadingPreview: {
    height: "100%",
    width: "100%",
    borderRadius: tokens.borderRadiusNone,
  },
  assetContentScrollArea: {
    height: "100%",
    minHeight: "0",
    overflow: "hidden",
  },
});

/** Text read for a table or a text file; a structure is read whole (up to its cap). */
const TEXT_CAP = ui.preview.textBytes;
const TABLE_ROWS = ui.preview.table;
const TEXT_LINES = ui.preview.text;

type Mode = "thumb" | "full";

interface AssetContentProps {
  asset: AssetSummary;
  kind: AssetKind;
  mode: Mode;
}

const Message = ({ asset, title }: { asset: AssetSummary; title: string }): JSX.Element => (
  <EmptyState
    title={title}
    action={
      <Button as="a" href={assetsApi.downloadUrl(asset.id)} download>
        Download file
      </Button>
    }
  />
);

const ImageContent = ({ asset }: { asset: AssetSummary }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.row}>
      <img src={assetsApi.downloadUrl(asset.id)} alt={asset.name} className={layoutStyles.img} />
    </div>
  );
};

const TableContent = ({
  name,
  text,
  partial,
  mode,
}: {
  name: string;
  text: string;
  partial: boolean;
  mode: Mode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const table = useMemo(
    () => parseTablePreview(text, name, TABLE_ROWS[mode], partial),
    [text, name, mode, partial],
  );
  const shown = table.rows.length;
  return (
    <div className={layoutStyles.tableContentColumn}>
      <div className={layoutStyles.scrollArea}>
        <Table className={layoutStyles.table}>
          <TableHeader className={layoutStyles.thead}>
            <TableRow>
              {occurrences(table.header, String).map(({ value: cell, key }) => (
                <TableHeaderCell key={key} className={layoutStyles.th}>
                  {cell}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {occurrences(table.rows, JSON.stringify).map(({ value: row, key }) => (
              <TableRow key={key} className={layoutStyles.tr}>
                {occurrences(row, String).map(({ value: cell, key }) => (
                  <TableCell key={key} className={layoutStyles.td}>
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className={layoutStyles.tableContentCaption}>
        {shown < table.totalRows || table.partial
          ? `First ${shown} of ${table.partial ? "more than " : ""}${table.totalRows.toLocaleString()} rows`
          : `${shown} rows`}
      </p>
    </div>
  );
};

const TextContent = ({ text, mode }: { text: string; mode: Mode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const lines = text.split(/\r?\n/).slice(0, TEXT_LINES[mode]);
  return <pre className={layoutStyles.pre}>{lines.join("\n")}</pre>;
};

export const AssetContent = ({ asset, kind, mode }: AssetContentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const generation = useContributionGeneration();
  const fileName = assetFileName(asset);
  const plugin = useMemo(() => {
    void generation;
    return filePreviewPluginRegistry.getPluginForFile(fileName, fileName);
  }, [generation, fileName]);
  const wantsBytes = Boolean(
    plugin && filePreviewPayload(plugin, { name: fileName, path: fileName }) === "bytes",
  );
  const cap = plugin?.whole
    ? Number.MAX_SAFE_INTEGER
    : kind === "structure"
      ? STRUCTURE_PREVIEW_CAP
      : TEXT_CAP;
  const tooLarge = !wantsBytes && kind === "structure" && (asset.sizeBytes ?? 0) > cap;
  const readsText =
    !wantsBytes &&
    !tooLarge &&
    (kind === "table" ||
      kind === "text" ||
      (kind === "structure" && plugin !== null) ||
      (plugin !== null && kind !== "image"));
  const text = useQuery({
    ...assetTextQueryOptions(asset.id, cap),
    enabled: readsText,
  });
  const bytes = useQuery({
    ...assetBytesQueryOptions(asset.id),
    enabled: Boolean(wantsBytes && kind !== "image"),
  });
  const meta = ASSET_KIND_META[kind];
  if (kind === "image") return <ImageContent asset={asset} />;
  if (tooLarge) return <Message asset={asset} title="Too large to preview" />;
  if (!readsText && !wantsBytes)
    return <Message asset={asset} title={`No preview for ${meta.label.toLowerCase()}`} />;
  const reading = wantsBytes ? bytes : text;
  if (reading.isPending)
    return (
      <SkeletonItem
        role="status"
        aria-label="Loading preview"
        className={layoutStyles.loadingPreview}
      />
    );
  if (reading.error)
    return (
      <ErrorBar
        sentence={`Could not read ${asset.name}.`}
        detail={reading.error instanceof Error ? reading.error.message : String(reading.error)}
      />
    );
  const { text: body, partial } = text.data ?? { text: "", partial: false };
  if (kind === "table" && !wantsBytes)
    return <TableContent name={fileName} text={body} partial={partial} mode={mode} />;
  if (plugin) {
    const Preview = plugin.Component;
    return (
      <div className={layoutStyles.assetContentScrollArea}>
        <Preview
          content={body}
          bytes={wantsBytes ? bytes.data : undefined}
          name={fileName}
          path={fileName}
          folderId=""
          assetId={asset.id}
        />
      </div>
    );
  }
  return <TextContent text={body} mode={mode} />;
};
