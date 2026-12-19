/**
 * An image file (Figma L07-6): centred on a checkerboard, fitted to the editor;
 * its pixel size and bytes in one muted line. Fit / 100% and Download are icons
 * in the tab row (icon OR text). No header row — the tab names the file. The
 * bytes are a TanStack query.
 */
import {
  Button,
  makeStyles,
  mergeClasses,
  ToggleButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ArrowDownloadRegular, FullScreenMaximizeRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useEffect, useMemo, useState } from "react";
import { workspaceApi } from "@/api";
import { workspaceFileBlobQueryOptions } from "@/app/state/entityQueries";
import type { RendererProps } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { formatBytes } from "@/lib/format-bytes";

const useLayoutStyles = makeStyles({
  checkerboard: {
    backgroundImage:
      "repeating-conic-gradient(var(--colorNeutralBackground3) 0% 25%, transparent 0% 50%)",
    backgroundSize: "16px 16px",
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
  imageViewerColumn: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    overflow: "auto",
    padding: tokens.spacingHorizontalL,
  },
  content: {
    backgroundColor: tokens.colorNeutralBackground1,
    backgroundSize: "16px 16px",
    backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
  },
  img: {
    maxHeight: "100%",
    minHeight: "0",
    maxWidth: "100%",
    objectFit: "contain",
  },
  imageViewerImg: {
    maxWidth: "none",
  },
  caption: {
    marginTop: tokens.spacingVerticalS,
    flex: "none",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
});

export const ImageViewer = ({ selection }: RendererProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const path = selection.objectType === "workspace-file" ? selection.objectId : "";
  const query = useQuery({ ...workspaceFileBlobQueryOptions(path), enabled: Boolean(path) });
  const url = useMemo(() => (query.data ? URL.createObjectURL(query.data) : null), [query.data]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  const [fit, setFit] = useState(true);
  const [pixels, setPixels] = useState<{ width: number; height: number } | null>(null);
  const name = path.split("/").pop() ?? path;

  return (
    <div className={layoutStyles.column}>
      <WorkspaceDocumentActions>
        <div className={layoutStyles.row}>
          <Tooltip content={fit ? "Actual size" : "Fit"} relationship="label">
            <ToggleButton
              onClick={() => setFit((value) => !value)}
              appearance="subtle"
              size="small"
              checked={fit}
              aria-label={fit ? "Actual size" : "Fit"}
              icon={<FullScreenMaximizeRegular aria-hidden className={layoutStyles.icon} />}
            />
          </Tooltip>
          <Tooltip content="Download" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              as="a"
              href={workspaceApi.downloadUrl(path)}
              download={name}
              aria-label="Download"
              icon={<ArrowDownloadRegular aria-hidden />}
            />
          </Tooltip>
        </div>
      </WorkspaceDocumentActions>
      <div
        className={mergeClasses(
          layoutStyles.imageViewerColumn,
          mergeClasses(layoutStyles.content, layoutStyles.checkerboard),
        )}
      >
        {query.isPending ? (
          <WorkbenchOperationState kind="loading" title="Loading image…" />
        ) : query.isError ? (
          <ErrorBar
            sentence="Could not load image."
            detail={query.error instanceof Error ? query.error.message : path}
          />
        ) : url ? (
          <>
            <img
              src={url}
              alt={name}
              onLoad={(event) =>
                setPixels({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                })
              }
              className={mergeClasses(fit ? layoutStyles.img : layoutStyles.imageViewerImg)}
            />
            <p className={layoutStyles.caption}>
              {pixels ? `${pixels.width} × ${pixels.height} · ` : ""}
              {formatBytes(query.data?.size ?? null)}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
};
