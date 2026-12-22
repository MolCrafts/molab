import { ui } from "@/lib/ui-tokens";
/**
 * Asset, file and knowledge-document Previews (Figma L12-5 … L12-7): what it
 * is, where it came from, the first lines of it. A file or a document is a
 * definition, so neither carries a status.
 */

import { Button, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import { ArrowDownloadRegular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import type { JSX } from "react";
import { assetsApi } from "@/api/assets";
import { ApiError } from "@/api/generated/core/ApiError";
import { entityMeta } from "@/app/entities/kinds";
import { runLabel } from "@/app/runs/runTitle";
import { mapAssets } from "@/app/state/api";
import { assetDetailQueryOptions } from "@/app/state/entityQueries";
import { getWorkspaceQueryScope } from "@/app/state/workspaceSwitchEvents";
import type { WorkspaceSnapshot } from "@/app/types";
import { formatBytes } from "@/lib/format-bytes";
import { occurrences } from "@/lib/occurrences";
import { getWorkspaceFs } from "@/lib/workspace-fs";
import { useKnowledgeBacklinksQuery, useKnowledgeNoteQuery } from "@/plugins/knowledge/queries";
import { KindIcon, PreviewFrame, PreviewKV, PreviewLink, PreviewSubhead } from "./PreviewFrame";
import { PreviewError, PreviewGone, PreviewLoading } from "./PreviewStates";
import { PreviewRow } from "./previewParts";
import type { PreviewTarget } from "./target";

const useLayoutStyles = makeStyles({
  pre: {
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  row: {
    display: "flex",
    gap: tokens.spacingHorizontalM,
  },
  text: {
    width: ui.row.compact,
    flex: "none",
    textAlign: "right",
    color: tokens.colorNeutralForeground2,
  },
  detail: {
    whiteSpace: "pre",
  },
  caption: {
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  filePreviewCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  scrollArea: {
    overflow: "hidden",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: "5",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  ul: {
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  button: {
    fontWeight: tokens.fontWeightRegular,
  },
  content: {
    paddingLeft: tokens.spacingHorizontalXXL,
  },
});

type ContentTarget = Extract<PreviewTarget, { kind: "asset" | "file" | "knowledge" }>;

interface ContentPreviewProps {
  target: ContentTarget;
  snapshot: WorkspaceSnapshot;
  onPreview: (target: PreviewTarget) => void;
  onOpen: (target: PreviewTarget) => void;
  onOpenInBackground: () => void;
  onClose: () => void;
}

const HEAD_LINES = ui.preview.lines;
const lastSegment = (path: string): string => path.split("/").filter(Boolean).pop() ?? path;

const Head = ({ text, total }: { text: string; total?: number }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const lines = text.split("\n");
  return (
    <>
      <pre className={layoutStyles.pre}>
        {occurrences(lines.slice(0, HEAD_LINES), String).map(({ value: line, key }, index) => (
          <div key={key} className={layoutStyles.row}>
            <span className={layoutStyles.text}>{index + 1}</span>
            <span className={layoutStyles.detail}>{line}</span>
          </div>
        ))}
      </pre>
      {lines.length > HEAD_LINES ? (
        <p className={layoutStyles.caption}>
          first {HEAD_LINES} of {total ?? lines.length} lines
        </p>
      ) : null}
    </>
  );
};

const FilePreview = ({
  target,
  ...frame
}: Omit<ContentPreviewProps, "snapshot" | "onPreview"> & {
  target: Extract<PreviewTarget, { kind: "file" }>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const text = useQuery({
    queryKey: ["preview-file-head", getWorkspaceQueryScope(), target.filePath],
    queryFn: () => getWorkspaceFs().readText(target.filePath),
    enabled: target.fileKind !== "image",
    staleTime: 30_000,
  });
  const props = {
    title: lastSegment(target.filePath),
    mono: true,
    onOpen: () => frame.onOpen(target),
    onOpenInBackground: frame.onOpenInBackground,
    onClose: frame.onClose,
  };
  if (text.isPending && target.fileKind !== "image")
    return <PreviewLoading {...props} kindLabel="file" />;
  if (text.isError) {
    // A file too large to read whole is not a failure: open it to page through it.
    if (text.error.message.includes("413")) {
      return (
        <PreviewFrame
          {...props}
          lead={<KindIcon icon={entityMeta("workspace-file").icon} />}
          context={`file · ${target.fileKind}`}
          copies={[{ label: "Path", value: target.filePath }]}
        >
          <p className={layoutStyles.filePreviewCaption}>Too large to preview — open it to read.</p>
        </PreviewFrame>
      );
    }
    return (
      <PreviewError
        {...props}
        kindLabel="file"
        message={text.error.message}
        onRetry={() => void text.refetch()}
      />
    );
  }
  return (
    <PreviewFrame
      {...props}
      lead={<KindIcon icon={entityMeta("workspace-file").icon} />}
      context={`file · ${target.filePath.split("/").slice(0, -1).join("/") || "/"} · ${target.fileKind}`}
      copies={[{ label: "Path", value: target.filePath }]}
    >
      {target.fileKind === "image" ? (
        <p className={layoutStyles.filePreviewCaption}>Image — open it to view.</p>
      ) : (
        <Head text={text.data ?? ""} />
      )}
    </PreviewFrame>
  );
};

const DocumentPreview = ({
  target,
  onPreview,
  ...frame
}: Omit<ContentPreviewProps, "snapshot"> & {
  target: Extract<PreviewTarget, { kind: "knowledge" }>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const note = useKnowledgeNoteQuery(target.path);
  const backlinks = useKnowledgeBacklinksQuery(target.path);
  const title = note.data?.name ?? lastSegment(target.path);
  const props = {
    title,
    onOpen: () => frame.onOpen(target),
    onOpenInBackground: frame.onOpenInBackground,
    onClose: frame.onClose,
  };
  if (note.isPending) return <PreviewLoading {...props} kindLabel="document" />;
  if (note.isError) {
    return (
      <PreviewError
        {...props}
        kindLabel="document"
        message={note.error.message}
        onRetry={() => void note.refetch()}
      />
    );
  }
  const firstParagraph =
    note.data.narrative
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .find((part) => part && !part.startsWith("#")) ?? "";
  const cited = backlinks.data?.backlinks ?? [];
  return (
    <PreviewFrame
      {...props}
      lead={<KindIcon icon={entityMeta("knowledge").icon} />}
      context={`${note.data.cls} · ${target.path.split("/knowledges/")[0] || "workspace"}`}
      copies={[{ label: "Path", value: target.path }]}
    >
      {firstParagraph ? <p className={layoutStyles.scrollArea}>{firstParagraph}</p> : null}
      {note.data.links.length > 0 ? (
        <>
          <PreviewSubhead>Cites</PreviewSubhead>
          <ul className={layoutStyles.ul}>
            {note.data.links.slice(0, ui.list.short).map((link) => (
              <PreviewRow key={link}>
                <span className={layoutStyles.identifier}>{link}</span>
              </PreviewRow>
            ))}
          </ul>
        </>
      ) : null}
      {cited.length > 0 ? (
        <>
          <PreviewSubhead>Cited by</PreviewSubhead>
          <ul className={layoutStyles.ul}>
            {cited.slice(0, ui.list.short).map((doc) => (
              <PreviewRow key={doc.relPath}>
                <PreviewLink
                  mono={false}
                  onClick={() => onPreview({ kind: "knowledge", path: doc.relPath })}
                >
                  {doc.name}
                </PreviewLink>
              </PreviewRow>
            ))}
          </ul>
        </>
      ) : null}
    </PreviewFrame>
  );
};

export const ContentPreview = (props: ContentPreviewProps): JSX.Element => {
  const { target, onPreview, onOpen, onOpenInBackground, onClose } = props;
  if (target.kind === "file") {
    return (
      <FilePreview
        target={target}
        onOpen={onOpen}
        onOpenInBackground={onOpenInBackground}
        onClose={onClose}
      />
    );
  }
  if (target.kind === "knowledge") {
    return (
      <DocumentPreview
        target={target}
        onPreview={onPreview}
        onOpen={onOpen}
        onOpenInBackground={onOpenInBackground}
        onClose={onClose}
      />
    );
  }
  return <AssetPreview {...props} target={target} />;
};

const AssetPreview = ({
  target,
  snapshot,
  onPreview,
  onOpen,
  onOpenInBackground,
  onClose,
}: ContentPreviewProps & { target: Extract<PreviewTarget, { kind: "asset" }> }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const detail = useQuery(assetDetailQueryOptions(target.assetId));
  const frame = {
    title: detail.data?.name ?? target.assetId,
    mono: true,
    onOpen: () => onOpen(target),
    onOpenInBackground,
    onClose,
  };
  if (detail.isPending) return <PreviewLoading {...frame} kindLabel="asset" />;
  if (detail.isError) {
    if (detail.error instanceof ApiError && detail.error.status === 404)
      return <PreviewGone {...frame} kindLabel="asset" />;
    return (
      <PreviewError
        {...frame}
        kindLabel="asset"
        message={detail.error.message}
        onRetry={() => void detail.refetch()}
      />
    );
  }
  const [asset] = mapAssets([detail.data]);
  const runId = asset.origin?.runId;
  const producer = runId ? snapshot.runs.find((run) => run.id === runId) : undefined;

  return (
    <PreviewFrame
      {...frame}
      lead={<KindIcon icon={entityMeta("asset").icon} />}
      context={["asset", asset.sizeBytes !== null ? formatBytes(asset.sizeBytes) : null]
        .filter(Boolean)
        .join(" · ")}
      copies={[
        { label: "Asset id", value: asset.id },
        ...(asset.ref ? [{ label: "Reference", value: asset.ref }] : []),
      ]}
      actions={
        <Tooltip content="Download" relationship="label">
          <Button
            icon={<ArrowDownloadRegular />}
            className={layoutStyles.button}
            appearance="secondary"
            size="small"
            as="a"
            href={assetsApi.downloadUrl(asset.id)}
            download
          />
        </Tooltip>
      }
    >
      <div className={layoutStyles.content}>
        <PreviewKV label="kind" mono={false}>
          {asset.kind}
        </PreviewKV>
        {producer ? (
          <PreviewKV label="produced by" mono={false}>
            <PreviewLink
              onClick={() =>
                onPreview({
                  kind: "run",
                  runId: producer.id,
                  projectId: producer.projectId,
                  experimentId: producer.experimentId,
                })
              }
            >
              {runLabel(producer)}
            </PreviewLink>
          </PreviewKV>
        ) : null}
        {asset.summary ? (
          <PreviewKV label="summary" mono={false}>
            {asset.summary}
          </PreviewKV>
        ) : null}
      </div>
    </PreviewFrame>
  );
};
