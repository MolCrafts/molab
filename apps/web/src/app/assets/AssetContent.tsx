import { ErrorBar } from "@molcrafts/ui/react-error";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { ui } from "@/lib/ui-tokens";
/**
 * What is inside an asset (L08): the image, the first rows of a table, the
 * structure through its file-preview plugin (MolVis), text — or, when nothing
 * can draw it, what it is and how to get it.
 */

import { Button, makeStyles, SkeletonItem, tokens } from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo } from "react";
import { assetsApi } from "@/api";
import { NumberedText } from "@/app/components/file/NumberedText";
import { TableRows } from "@/app/components/file/TableViews";
import {
  assetBytesQueryOptions,
  assetTextQueryOptions,
  STRUCTURE_PREVIEW_CAP,
} from "@/app/state/entityQueries";
import type { AssetSummary } from "@/app/types";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { filePreviewPayload, filePreviewPluginRegistry } from "@/lib/file-preview-plugins";
import { ASSET_KIND_META, type AssetKind, assetFileName } from "./assetKinds";
import { parseTablePreview } from "./tablePreview";

const useLayoutStyles = makeStyles({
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
const TABLE_ROWS = ui.preview.logLines;

interface AssetContentProps {
  asset: AssetSummary;
  kind: AssetKind;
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

export const AssetContent = ({ asset, kind }: AssetContentProps): JSX.Element => {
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
      kind === "json" ||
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
    return (
      <TableRows
        label={asset.name}
        table={parseTablePreview(body, fileName, TABLE_ROWS, partial)}
      />
    );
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
  return <NumberedText text={body} />;
};
