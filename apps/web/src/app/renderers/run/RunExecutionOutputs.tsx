import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import {
  ArchiveRegular,
  DocumentArrowRightRegular,
  DocumentRegular,
  FolderRegular,
  WindowConsoleRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, Suspense, useMemo, useState } from "react";
import { ApiError } from "@/api/generated";
import type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
import type { RunFileNode } from "@/api/generated/models/RunFileNode";
import { EmptyState } from "@/app/components/entity";
import { type TreeNode, TreeView } from "@/app/panels/TreeView";
import {
  artifactBytesQueryOptions,
  artifactContentQueryOptions,
  runFileBlobQueryOptions,
  runFileBytesQueryOptions,
  runFileTextQueryOptions,
} from "@/app/state/entityQueries";
import { LOG_STREAMS, type LogStream, logFileOf } from "@/app/state/executionLog";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { filePreviewPayload, filePreviewPluginRegistry } from "@/lib/file-preview-plugins";
import { formatBytes } from "@/lib/format-bytes";
import {
  isBinaryTrajectoryName,
  isRankedStructureName,
  structureRank,
} from "@/lib/structure-files";
import { useObjectUrl } from "@/lib/use-object-url";

const useLayoutStyles = makeStyles({
  fill: { height: "100%", minHeight: 0 },
  chart: { height: "320px" },
  row: {
    display: "flex",
  },
  content: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  runExecutionOutputsCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runExecutionOutputsCaption2: {
    letterSpacing: "-0.02em",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  grid: {
    display: "grid",
  },
  scrollArea: {
    minHeight: "0",
    gridTemplateColumns: "minmax(240px,34%) 1fr",
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  runExecutionOutputsScrollArea: {
    minHeight: "0",
    overflow: "auto",
    borderRightStyle: "solid",
    borderRightWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    padding: tokens.spacingHorizontalS,
  },
  runExecutionOutputsScrollArea2: {
    position: "relative",
    minHeight: "0",
    overflow: "auto",
  },
  runExecutionOutputsRow: {
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runExecutionOutputsCaption3: {
    padding: tokens.spacingHorizontalL,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  iframe: {
    height: "100%",
    width: "100%",
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("0"),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  binaryPreviewRow: {
    display: "flex",
    minHeight: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalL,
  },
  img: {
    maxHeight: "100%",
    maxWidth: "100%",
    objectFit: "contain",
  },
  icon: {
    marginRight: tokens.spacingHorizontalS,
    width: "1rem",
    height: "1rem",
  },
  pre: {
    height: "100%",
    overflow: "auto",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    padding: tokens.spacingHorizontalL,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
});

type SelectedOutput =
  | { kind: "artifact"; id: string }
  | { kind: "file"; path: string }
  | { kind: "stdio"; name: "stdout" | "stderr" | "runtime" };

interface RunExecutionOutputsProps {
  outputs: ExecutionOutputsResponse | null;
  error: string | null;
  projectId: string;
  experimentId: string;
  runId: string;
  selectedExecutionId: string | null;
  /** Fill the parent instead of the fixed chart height. */
  fill?: boolean;
  /**
   * Label for files this attempt registered. "Run products" only when this
   * attempt is the sealed run result; otherwise they are just its registrations.
   */
  assetGroupLabel?: string;
  /**
   * Open this output until the user picks one for the current execution.
   * A later click wins, and survives switching away and back.
   */
  preferred?: SelectedOutput | null;
  /**
   * Read `preferred` from this attempt when it is not the one whose tree is open.
   * A click in the tree returns the preview to `selectedExecutionId`.
   */
  preferredExecutionId?: string | null;
  /** Title of a preferred artifact that is not in this attempt's tree. */
  preferredTitle?: string | null;
  /** The user picked a node in this attempt's tree. */
  onUserPick?: () => void;
  /**
   * Open one of the attempt's log streams in the log view. When given, the
   * attempt's `run.log` / `stdout.log` / `stderr.log` and the StdIO entries
   * open there instead of previewing as plain text.
   */
  onOpenLog?: (stream: LogStream) => void;
}

/** The log stream an StdIO entry stands for (`runtime` is the attempt's run.log). */
const STDIO_STREAM: Record<"stdout" | "stderr" | "runtime", LogStream> = {
  stdout: "stdout",
  stderr: "stderr",
  runtime: "run",
};

const formatSize = (size: number | null | undefined): string | undefined =>
  size == null ? undefined : formatBytes(size);

/** Open each tier and its task folders (`out/<task>`) so products are one click away. */
const taskDirIds = (rows: RunFileNode[]): string[] => {
  const ids = new Set<string>();
  for (const row of rows) {
    const parts = row.relPath.split("/").filter(Boolean);
    if (parts.length > 1) ids.add(`dir:${parts[0]}`);
    if (parts.length > 2) ids.add(`dir:${parts[0]}/${parts[1]}`);
  }
  return [...ids];
};

/** Files a browser draws itself; everything else previews as text. */
type BinaryKind = "image" | "pdf";
const binaryKindOf = (path: string): BinaryKind | null => {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return "image";
  if (ext === "pdf") return "pdf";
  return null;
};

const buildFileTree = (rows: RunFileNode[], onSelect: (path: string) => void): TreeNode[] => {
  const roots: TreeNode[] = [];
  const dirs = new Map<string, TreeNode>();
  for (const row of rows) {
    const parts = row.relPath.split("/").filter(Boolean);
    const leaf: TreeNode = {
      id: `file:${row.relPath}`,
      label: parts[parts.length - 1] ?? row.name,
      icon: DocumentRegular,
      meta: formatSize(row.size),
      onSelect: () => onSelect(row.relPath),
    };
    let siblings = roots;
    let currentPath = "";
    for (let index = 0; index < parts.length - 1; index += 1) {
      currentPath = currentPath ? `${currentPath}/${parts[index]}` : parts[index];
      const dirId = `dir:${currentPath}`;
      let dir = dirs.get(dirId);
      if (!dir) {
        dir = { id: dirId, label: parts[index], icon: FolderRegular, children: [] };
        dirs.set(dirId, dir);
        siblings.push(dir);
      }
      if (!dir.children) dir.children = [];
      siblings = dir.children;
    }
    siblings.push(leaf);
  }
  return roots;
};

export const RunExecutionOutputs = ({
  outputs,
  error,
  projectId,
  experimentId,
  runId,
  selectedExecutionId,
  fill = false,
  preferred = null,
  preferredExecutionId = null,
  preferredTitle = null,
  onUserPick,
  onOpenLog,
  assetGroupLabel = "Run products",
}: RunExecutionOutputsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [picked, setPicked] = useState<{
    executionId: string;
    selected: SelectedOutput;
  } | null>(null);
  const preferredArtifactId = preferred?.kind === "artifact" ? preferred.id : null;
  const [trackedPreferred, setTrackedPreferred] = useState(preferredArtifactId);
  if (trackedPreferred !== preferredArtifactId) {
    setTrackedPreferred(preferredArtifactId);
    if (preferredArtifactId) setPicked(null);
  }
  const userPick =
    picked && selectedExecutionId !== null && picked.executionId === selectedExecutionId
      ? picked.selected
      : null;
  const contributionGeneration = useContributionGeneration();
  const defaultStructure = useMemo((): SelectedOutput | null => {
    if (!outputs || !selectedExecutionId) return null;
    const ranked: { rank: number; selected: SelectedOutput }[] = [];
    for (const item of outputs.assets ?? []) {
      if (!isRankedStructureName(item.title)) continue;
      ranked.push({ rank: structureRank(item.title), selected: { kind: "artifact", id: item.id } });
    }
    for (const row of outputs.unregistered ?? []) {
      if (!isRankedStructureName(row.name)) continue;
      ranked.push({
        rank: structureRank(row.name),
        selected: { kind: "file", path: row.relPath },
      });
    }
    ranked.sort((left, right) => left.rank - right.rank);
    return ranked[0]?.selected ?? null;
  }, [outputs, selectedExecutionId]);
  const selected =
    userPick ?? (selectedExecutionId !== null ? (preferred ?? defaultStructure) : null);
  const readingExecutionId =
    !userPick && preferredExecutionId ? preferredExecutionId : (selectedExecutionId ?? "");
  const frameClass = fill ? layoutStyles.fill : layoutStyles.chart;
  const choose = (next: SelectedOutput): void => {
    if (!selectedExecutionId) return;
    setPicked({ executionId: selectedExecutionId, selected: next });
    onUserPick?.();
  };

  const artifactId = selected?.kind === "artifact" ? selected.id : "";
  const filePath = selected?.kind === "file" ? selected.path : "";
  const previewName =
    selected?.kind === "artifact"
      ? (outputs?.assets?.find((item) => item.id === selected.id)?.title ??
        (preferred?.kind === "artifact" && preferred.id === selected.id
          ? (preferredTitle ?? "")
          : ""))
      : selected?.kind === "file"
        ? (selected.path.split("/").pop() ?? selected.path)
        : "";
  const plugin = useMemo(() => {
    void contributionGeneration;
    if (!previewName) return null;
    return filePreviewPluginRegistry.getPluginForFile(previewName, previewName);
  }, [contributionGeneration, previewName]);
  const wantsBytes =
    plugin !== null &&
    filePreviewPayload(plugin, { name: previewName, path: filePath || previewName }) === "bytes";
  const binaryTrajectory = isBinaryTrajectoryName(previewName);
  const artifactQuery = useQuery({
    ...artifactContentQueryOptions(
      projectId,
      experimentId,
      runId,
      readingExecutionId,
      artifactId,
      plugin?.whole === true,
    ),
    enabled:
      selected?.kind === "artifact" &&
      !wantsBytes &&
      !binaryTrajectory &&
      readingExecutionId !== "",
  });
  const artifactBytes = useQuery({
    ...artifactBytesQueryOptions(projectId, experimentId, runId, readingExecutionId, artifactId),
    enabled: selected?.kind === "artifact" && wantsBytes && readingExecutionId !== "",
  });
  const binaryKind =
    selected?.kind === "file" && !wantsBytes && !binaryTrajectory ? binaryKindOf(filePath) : null;
  const fileQuery = useQuery({
    ...runFileTextQueryOptions(projectId, experimentId, runId, readingExecutionId, filePath),
    enabled:
      selected?.kind === "file" &&
      !wantsBytes &&
      binaryKind === null &&
      !binaryTrajectory &&
      readingExecutionId !== "",
  });
  const fileBytes = useQuery({
    ...runFileBytesQueryOptions(projectId, experimentId, runId, readingExecutionId, filePath),
    enabled: selected?.kind === "file" && wantsBytes && readingExecutionId !== "",
  });
  const blobQuery = useQuery({
    ...runFileBlobQueryOptions(projectId, experimentId, runId, readingExecutionId, filePath),
    enabled: binaryKind !== null && readingExecutionId !== "",
  });
  const blobUrl = useObjectUrl(binaryKind ? blobQuery.data : undefined);
  const fileError = binaryKind ? blobQuery.error : wantsBytes ? fileBytes.error : fileQuery.error;
  const previewPending =
    (selected?.kind === "artifact" && !wantsBytes && artifactQuery.isPending) ||
    (selected?.kind === "artifact" && wantsBytes && artifactBytes.isPending) ||
    (selected?.kind === "file" && !wantsBytes && binaryKind === null && fileQuery.isPending) ||
    (selected?.kind === "file" && wantsBytes && fileBytes.isPending) ||
    (binaryKind !== null && blobQuery.isPending);

  const activeError =
    selected?.kind === "artifact"
      ? wantsBytes
        ? artifactBytes.error
        : artifactQuery.error
      : selected?.kind === "file"
        ? fileError
        : null;
  const previewError =
    activeError instanceof ApiError && activeError.status === 404
      ? "Asset bytes not found for this execution."
      : activeError instanceof Error
        ? activeError.message
        : activeError
          ? "Preview unavailable"
          : null;
  const preview =
    selected?.kind === "stdio"
      ? (outputs?.[selected.name] ?? `No ${selected.name} captured.`)
      : selected?.kind === "artifact"
        ? (artifactQuery.data ?? null)
        : selected?.kind === "file"
          ? (fileQuery.data ?? null)
          : null;
  const previewBytes = wantsBytes
    ? selected?.kind === "artifact"
      ? (artifactBytes.data ?? null)
      : selected?.kind === "file"
        ? (fileBytes.data ?? null)
        : null
    : null;

  if (!selectedExecutionId) {
    return (
      <div className={mergeClasses(layoutStyles.row, frameClass, layoutStyles.content)}>
        <EmptyState title="Select an attempt" />
      </div>
    );
  }
  if (error) {
    return <ErrorBar sentence="Could not load the outputs." detail={error} />;
  }
  if (!outputs) {
    return <p className={layoutStyles.runExecutionOutputsCaption}>Loading outputs…</p>;
  }

  const registered = outputs.assets ?? [];
  const files = outputs.unregistered ?? [];

  const assetNodes: TreeNode[] = registered.map((item) => ({
    id: `artifact:${item.id}`,
    label: item.title,
    icon: ArchiveRegular,
    meta: formatBytes(item.size),
    right: item.mediaType ? (
      <span className={layoutStyles.runExecutionOutputsCaption2}>{item.mediaType}</span>
    ) : undefined,
    onSelect: () => choose({ kind: "artifact", id: item.id }),
  }));

  const stdioNodes: TreeNode[] = (["stdout", "stderr", "runtime"] as const).map((name) => ({
    id: `stdio:${name}`,
    label: name,
    icon: WindowConsoleRegular,
    onSelect: () => (onOpenLog ? onOpenLog(STDIO_STREAM[name]) : choose({ kind: "stdio", name })),
  }));

  const nodes: TreeNode[] = [
    ...(assetNodes.length > 0
      ? [
          {
            id: "assets",
            label: assetGroupLabel,
            icon: ArchiveRegular,
            children: assetNodes,
          } satisfies TreeNode,
        ]
      : []),
    ...(files.length > 0
      ? [
          {
            id: "files",
            label: "Attempt files",
            icon: FolderRegular,
            children: buildFileTree(files, (path) => {
              const stream = onOpenLog
                ? LOG_STREAMS.find((item) => logFileOf(item) === path)
                : undefined;
              if (stream && onOpenLog) onOpenLog(stream);
              else choose({ kind: "file", path });
            }),
          } satisfies TreeNode,
        ]
      : []),
    {
      id: "stdio",
      label: "StdIO",
      icon: WindowConsoleRegular,
      children: stdioNodes,
    },
  ];

  const showingThisAttempt = readingExecutionId === selectedExecutionId;
  const activeId =
    selected && showingThisAttempt
      ? selected.kind === "artifact"
        ? `artifact:${selected.id}`
        : selected.kind === "file"
          ? `file:${selected.path}`
          : `stdio:${selected.name}`
      : undefined;

  return (
    <div className={mergeClasses(layoutStyles.grid, frameClass, layoutStyles.scrollArea)}>
      <div className={layoutStyles.runExecutionOutputsScrollArea}>
        <TreeView
          nodes={nodes}
          activeId={activeId}
          expandPath={["assets", "files", "stdio", ...taskDirIds(files)]}
          emptyTitle="No outputs"
        />
      </div>
      <div className={layoutStyles.runExecutionOutputsScrollArea2}>
        {binaryKind && !previewError ? (
          <BinaryPreview kind={binaryKind} url={blobUrl} name={filePath} />
        ) : previewPending &&
          !previewError &&
          (wantsBytes ? previewBytes == null : preview == null) ? (
          <div className={layoutStyles.runExecutionOutputsRow}>Loading preview…</div>
        ) : plugin &&
          !previewError &&
          (wantsBytes ? previewBytes !== null : typeof preview === "string") ? (
          <Suspense
            fallback={<div className={layoutStyles.runExecutionOutputsRow}>Loading preview…</div>}
          >
            <plugin.Component
              content={typeof preview === "string" ? preview : ""}
              bytes={wantsBytes ? (previewBytes ?? undefined) : undefined}
              name={previewName}
              path={filePath || previewName}
              folderId=""
              assetId={selected?.kind === "artifact" ? selected.id : undefined}
            />
          </Suspense>
        ) : binaryTrajectory && !plugin ? (
          <p className={layoutStyles.runExecutionOutputsCaption3}>
            No preview plugin claims this file.
          </p>
        ) : (
          <Preview value={preview} error={previewError} empty="Select an output" />
        )}
      </div>
    </div>
  );
};

const BinaryPreview = ({
  kind,
  url,
  name,
}: {
  kind: BinaryKind;
  url: string | null;
  name: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  if (!url) {
    return <div className={layoutStyles.runExecutionOutputsRow}>Loading preview…</div>;
  }
  if (kind === "pdf") {
    return <iframe title={name} src={url} className={layoutStyles.iframe} />;
  }
  return (
    <div className={layoutStyles.binaryPreviewRow}>
      <img src={url} alt={name} className={layoutStyles.img} />
    </div>
  );
};

const Preview = ({
  value,
  error,
  empty,
}: {
  value: string | null;
  error: string | null;
  empty: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  if (error) return <ErrorBar sentence="Could not preview the output." detail={error} />;
  if (value === null) {
    return (
      <div className={layoutStyles.runExecutionOutputsRow}>
        <DocumentArrowRightRegular className={layoutStyles.icon} />
        {empty}
      </div>
    );
  }
  return <pre className={layoutStyles.pre}>{value}</pre>;
};
