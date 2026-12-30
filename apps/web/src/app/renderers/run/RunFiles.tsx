/**
 * Run Files: one attempt's files in a tree, and the one picked beside it. A
 * delimited file is a chart or a table, an image is itself, anything else is
 * text, followed while the attempt writes it. A file a plugin reads (a
 * structure, a metrics file, a job's output) links to that plugin's tab.
 */

import {
  Body1Strong,
  Button,
  makeStyles,
  SearchBox,
  Switch,
  tokens,
} from "@fluentui/react-components";
import {
  CopyRegular,
  FolderOpenRegular,
  LinkRegular,
  PlugConnectedRegular,
} from "@fluentui/react-icons";
import type { RunViewContribution } from "@molcrafts/molab-plugin";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useContext, useEffect, useMemo, useState } from "react";
import { workspaceApi } from "@/api";
import { parseTablePreview } from "@/app/assets/tablePreview";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { IconAction, Muted, View, ViewBar } from "@/app/components/entity/view";
import { DownloadAction } from "@/app/components/file/DownloadAction";
import { NumberedText } from "@/app/components/file/NumberedText";
import {
  canChart,
  type TableMode,
  TableModeToggle,
  TableSection,
} from "@/app/components/file/TableSection";
import { rowsText } from "@/app/components/file/TableViews";
import {
  journalRefetchInterval,
  runFilesQueryOptions,
  runFileTextQueryOptions,
} from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { AttemptControl } from "@/components/run/RunOutputView";
import { WorkbenchOperationState } from "@/components/workbench";
import { listRunViewContributions, useContributionGeneration } from "@/lib/contribution-runtime";
import { copyText } from "@/lib/copyText";
import { flattenFileNodes, matchesMatcher } from "@/lib/file-type-discovery";
import { formatDateTime } from "@/lib/format";
import { formatBytes } from "@/lib/format-bytes";
import { ui } from "@/lib/ui-tokens";
import { FileTree } from "./FileTree";
import { fileBranches, fileName, preferredLog, taskOf, viewOf } from "./filesModel";

const useStyles = makeStyles({
  search: { width: ui.pane.rail },
  body: {
    display: "grid",
    flexGrow: 1,
    minHeight: 0,
    gridTemplateColumns: `${ui.pane.comfortable} minmax(0, 1fr)`,
    [ui.media.narrow]: { gridTemplateColumns: "minmax(0, 1fr)", overflow: "auto" },
  },
  tree: {
    minHeight: 0,
    overflow: "auto",
    paddingBlock: tokens.spacingVerticalS,
    paddingInline: tokens.spacingHorizontalL,
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  head: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    flexShrink: 0,
    minHeight: ui.row.touch,
    paddingLeft: tokens.spacingHorizontalXXL,
    paddingRight: tokens.spacingHorizontalL,
  },
  name: {
    margin: 0,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  meta: { whiteSpace: "nowrap" },
  grow: { flexGrow: 1 },
  image: {
    maxWidth: "100%",
    maxHeight: "100%",
    objectFit: "contain",
    alignSelf: "flex-start",
    paddingInline: tokens.spacingHorizontalXXL,
  },
  note: { padding: tokens.spacingHorizontalXXL },
});

/** Where Files opens: an attempt, one of its files and a line of it. */
export interface FilesFocus {
  executionId: string;
  /** Null opens the attempt's log. */
  path?: string | null;
  /** 1-based line to scroll to. */
  line?: number | null;
}

type RunKey = Pick<RunSummary, "projectId" | "experimentId" | "id">;

/** One attempt's files, as the server lists them. */
export const useAttemptFiles = (
  run: RunKey,
  attempt: Pick<ExecutionRecordSummary, "executionId" | "status"> | null,
) => {
  const listing = useQuery({
    ...runFilesQueryOptions(run.projectId, run.experimentId, run.id, attempt?.executionId ?? ""),
    enabled: attempt !== null,
    refetchInterval: journalRefetchInterval(attempt?.status) ? 10_000 : false,
    refetchIntervalInBackground: false,
  });
  const files = useMemo(
    () =>
      (listing.data ? flattenFileNodes(listing.data.nodes) : []).sort((a, b) =>
        a.relPath.localeCompare(b.relPath),
      ),
    [listing.data],
  );
  return { files, dir: listing.data?.runDir ?? null, listing };
};

type ListingNodes = NonNullable<ReturnType<typeof useAttemptFiles>["listing"]["data"]>["nodes"];

/** When a listed file last changed, in ISO; null when the server did not say. */
const modifiedAt = (nodes: ListingNodes | undefined, path: string): string | null => {
  for (const node of nodes ?? []) {
    if (node.relPath === path)
      return node.modified ? new Date(node.modified * 1000).toISOString() : null;
    const inside = modifiedAt(node.children, path);
    if (inside) return inside;
  }
  return null;
};

/** The registered run views that read `path`. */
const useReaders = (path: string, size: number | null | undefined): RunViewContribution[] => {
  const generation = useContributionGeneration();
  return useMemo(() => {
    void generation;
    const file = { name: fileName(path), relPath: path, type: "file" as const, size };
    return listRunViewContributions().filter(
      ({ files }) => files !== undefined && matchesMatcher(files, file),
    );
  }, [generation, path, size]);
};

interface OpenFileProps {
  run: RunKey;
  executionId: string;
  path: string;
  size: number | null | undefined;
  modified: string | null;
  /** Workspace-relative path of the file; null until the listing says where it is. */
  location: string | null;
  live: boolean;
  line: number | null;
  onOpenTab: (tab: string) => void;
  onReveal: (path: string) => void;
}

const OpenFile = ({
  run,
  executionId,
  path,
  size,
  modified,
  location,
  live,
  line,
  onOpenTab,
  onReveal,
}: OpenFileProps): JSX.Element => {
  const styles = useStyles();
  const view = viewOf(path);
  const readers = useReaders(path, size);
  const [mode, setMode] = useState<TableMode>("chart");
  const [follow, setFollow] = useState(true);
  const growing = live && view === "text";
  const read = useQuery({
    ...runFileTextQueryOptions(run.projectId, run.experimentId, run.id, executionId, path),
    enabled: view !== "image",
    refetchInterval: live ? ui.timing.liveRefresh : false,
    refetchIntervalInBackground: false,
  });
  const sources = useMemo(
    () =>
      view === "table" && read.data !== undefined
        ? [
            {
              key: path,
              label: fileName(path),
              table: parseTablePreview(read.data, path, ui.preview.logLines),
            },
          ]
        : [],
    [view, read.data, path],
  );
  const table = sources[0]?.table;
  const charts = canChart(sources);
  const href = location ? workspaceApi.downloadUrl(location) : null;
  const facts = [taskOf(path), formatBytes(size), formatDateTime(modified)].filter(Boolean);

  return (
    <View>
      <div className={styles.head}>
        <Body1Strong as="h2" className={styles.name} title={path}>
          {fileName(path)}
        </Body1Strong>
        <Muted className={styles.meta}>{facts.join(" · ")}</Muted>
        <span className={styles.grow} />
        {table && <Muted className={styles.meta}>{rowsText(table)}</Muted>}
        {readers.map(({ id, label, icon: Icon = PlugConnectedRegular }) => (
          <Button
            key={id}
            size="small"
            appearance="subtle"
            icon={<Icon />}
            onClick={() => onOpenTab(id)}
          >
            Open in {label}
          </Button>
        ))}
        {charts && <TableModeToggle mode={mode} onChange={setMode} />}
        {growing && (
          <Switch
            label="Follow"
            checked={follow}
            onChange={(_, { checked }) => setFollow(checked)}
          />
        )}
        {view === "text" && (
          <IconAction
            label="Copy text"
            icon={CopyRegular}
            disabled={!read.data}
            onClick={() => copyText(read.data ?? "", fileName(path))}
          />
        )}
        <IconAction
          label="Copy path"
          icon={LinkRegular}
          disabled={!location}
          onClick={() => copyText(location ?? "", "path")}
        />
        <IconAction
          label="Show in Explorer"
          icon={FolderOpenRegular}
          disabled={!location}
          onClick={() => location && onReveal(location)}
        />
        <DownloadAction label="Download" href={href} />
      </div>
      {view === "image" ? (
        href && <img className={styles.image} src={href} alt={fileName(path)} />
      ) : read.isPending ? (
        <WorkbenchOperationState kind="loading" title={`Reading ${fileName(path)}`} />
      ) : read.error ? (
        <ErrorBar sentence={`Could not read ${fileName(path)}.`} detail={read.error.message} />
      ) : view === "table" ? (
        <TableSection inset label={path} sources={sources} mode={charts ? mode : "table"} />
      ) : read.data ? (
        <NumberedText text={read.data} line={line} follow={growing && follow && !line} />
      ) : (
        <div className={styles.note}>
          <Muted>This file is empty.</Muted>
        </div>
      )}
    </View>
  );
};

export interface RunFilesProps {
  run: RunSummary;
  /** The attempt the page shows. */
  attempt: ExecutionRecordSummary | null;
  focus: FilesFocus | null;
  /** Open another tab of the run: a plugin view that reads the file. */
  onOpenTab: (tab: string) => void;
  /** Reveal a file in the workspace file manager (workspace-relative path). */
  onReveal: (path: string) => void;
}

export const RunFiles = ({
  run,
  attempt,
  focus,
  onOpenTab,
  onReveal,
}: RunFilesProps): JSX.Element => {
  const styles = useStyles();
  const picker = useContext(AttemptControl);
  const { files, dir, listing } = useAttemptFiles(run, attempt);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<{ path: string | null; line: number | null } | null>(null);
  useEffect(() => {
    if (focus) setChosen({ path: focus.path ?? null, line: focus.line ?? null });
  }, [focus]);
  const branches = useMemo(() => fileBranches(files, query), [files, query]);

  if (!attempt) return <EmptyState className={styles.note} title="No files yet" />;
  // The same file stays open across attempts; an attempt without it opens its log.
  const shown =
    files.find((file) => file.relPath === chosen?.path) ??
    files.find((file) => file.relPath === preferredLog(files));
  const total = files.reduce((sum, file) => sum + (file.size ?? 0), 0);
  const root = dir?.replace(/^\/+|\/+$/g, "");

  return (
    <View>
      <ViewBar
        end={
          listing.data && (
            <Muted>
              {files.length} {files.length === 1 ? "file" : "files"}, {formatBytes(total)}
            </Muted>
          )
        }
      >
        <SearchBox
          appearance="underline"
          size="small"
          className={styles.search}
          placeholder="Filter files"
          value={query}
          onChange={(_, { value }) => setQuery(value)}
        />
        {picker}
      </ViewBar>
      <div className={styles.body}>
        <nav className={styles.tree} aria-label="Run files">
          {listing.isPending ? (
            <Muted>Listing files…</Muted>
          ) : (
            <FileTree
              branches={branches}
              selected={shown?.relPath ?? null}
              onSelect={(path) => setChosen({ path, line: null })}
            />
          )}
        </nav>
        {listing.error ? (
          <ErrorBar sentence="Could not list the files." detail={listing.error.message} />
        ) : shown ? (
          <OpenFile
            key={`${attempt.executionId}:${shown.relPath}`}
            run={run}
            executionId={attempt.executionId}
            path={shown.relPath}
            size={shown.size}
            modified={modifiedAt(listing.data?.nodes, shown.relPath)}
            location={root ? `${root}/${shown.relPath}` : null}
            live={Boolean(journalRefetchInterval(attempt.status))}
            line={chosen?.line ?? null}
            onOpenTab={onOpenTab}
            onReveal={onReveal}
          />
        ) : (
          !listing.isPending && (
            <EmptyState className={styles.note} title={`${attempt.executionId} wrote no files`} />
          )
        )}
      </div>
    </View>
  );
};
