/**
 * Run Files: what the run wrote. The product first (what the page's attempt
 * registered), then that attempt's files, then "Show e01 files" for each
 * earlier attempt; the file picked opens on the right — a log or text file as
 * text (followed while the attempt is live), an image product as itself. A
 * file a plugin claims (a structure for MolVis, a scheduler file for Molq)
 * offers that plugin's view as an action on the right, not as a run tab.
 */

import {
  Button,
  Link,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { CopyRegular } from "@fluentui/react-icons";
import type { RunAttempt, RunViewContribution } from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useEffect, useMemo, useState } from "react";
import { assetsApi } from "@/api";
import type { ManagedAssetResponse } from "@/api/generated/models/ManagedAssetResponse";
import { LazySurface } from "@/app/layout/LazySurface";
import {
  executionOutputsQueryOptions,
  journalRefetchInterval,
  runFilesQueryOptions,
  runFileTextQueryOptions,
} from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { listRunViewContributions, useContributionGeneration } from "@/lib/contribution-runtime";
import type { FileMatchContext } from "@/lib/contribution-types";
import { flattenFileNodes, matchesMatcher } from "@/lib/file-type-discovery";
import { formatSize } from "@/lib/format";
import { runResultExecution } from "./runStory";
import { useRunViewHost } from "./useRunViews";

const useStyles = makeStyles({
  root: {
    display: "grid",
    gridTemplateColumns: "minmax(240px, 340px) minmax(0, 1fr)",
    height: "100%",
    minHeight: 0,
  },
  side: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalL,
    overflowY: "auto",
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalL,
    ...shorthands.borderRight(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  group: { display: "grid", gap: tokens.spacingVerticalXXS, margin: 0, padding: 0 },
  heading: {
    margin: 0,
    paddingInline: tokens.spacingHorizontalS,
    paddingBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
  },
  list: { display: "grid", margin: 0, padding: 0, listStyleType: "none" },
  file: {
    display: "flex",
    width: "100%",
    minHeight: "28px",
    justifyContent: "space-between",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontWeight: tokens.fontWeightRegular,
    textAlign: "left",
  },
  selected: { backgroundColor: tokens.colorNeutralBackground1Selected },
  fileName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  fileSize: {
    flexShrink: 0,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
    fontVariantNumeric: "tabular-nums",
  },
  product: {
    display: "grid",
    width: "100%",
    justifyItems: "start",
    gap: "2px",
    paddingBlock: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalS,
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
  },
  productName: { fontFamily: tokens.fontFamilyMonospace, overflowWrap: "anywhere" },
  productMeta: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground3 },
  earlier: {
    margin: 0,
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  inherit: { fontSize: "inherit" },
  main: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    minWidth: 0,
    minHeight: 0,
    paddingBlock: tokens.spacingVerticalL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  head: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, flexWrap: "wrap" },
  name: {
    margin: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  meta: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground3 },
  actions: { marginInlineStart: "auto", display: "flex", gap: tokens.spacingHorizontalS },
  text: {
    margin: 0,
    flex: "0 1 auto",
    minHeight: 0,
    overflow: "auto",
    padding: tokens.spacingHorizontalM,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
    alignSelf: "stretch",
    maxHeight: "100%",
  },
  image: {
    maxWidth: "100%",
    alignSelf: "flex-start",
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  note: { margin: 0, color: tokens.colorNeutralForeground2 },
  plugin: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" },
});

/** Where Files opens: an attempt, one of its files, and optionally a plugin's view of it. */
export interface FilesFocus {
  executionId: string;
  path?: string | null;
  /** A run view contribution id (molvis, molq) to open on that attempt. */
  view?: string | null;
  /** 1-based line to scroll to. */
  line?: number | null;
}

/** How a person reads an attempt's files: their own output first, molab's records last. */
export const fileRank = (path: string): number => {
  const name = path.split("/").pop() ?? path;
  if (/^(stdout|stderr)(\.log)?$/.test(name)) return 0;
  if (name === "run.log" || name === "traceback.txt") return 2;
  if (name === "execution.json" || name === "workflow.json") return 3;
  return 1;
};

export const sortFiles = <File extends { relPath: string }>(files: readonly File[]): File[] =>
  [...files].sort(
    (a, b) => fileRank(a.relPath) - fileRank(b.relPath) || a.relPath.localeCompare(b.relPath),
  );

/** The log an attempt opens on: stdout, else molab's run log, else its first file. */
export const preferredLog = (files: readonly { relPath: string }[]): string | null => {
  const sorted = sortFiles(files);
  return (
    sorted.find((file) => /(^|\/)stdout(\.log)?$/.test(file.relPath))?.relPath ??
    sorted.find((file) => file.relPath === "run.log")?.relPath ??
    sorted[0]?.relPath ??
    null
  );
};

/** One attempt's files, as the server lists them. */
export const useAttemptFiles = (
  run: Pick<RunSummary, "projectId" | "experimentId" | "id">,
  attempt: Pick<ExecutionRecordSummary, "executionId" | "status"> | null,
) => {
  const listing = useQuery({
    ...runFilesQueryOptions(run.projectId, run.experimentId, run.id, attempt?.executionId ?? ""),
    enabled: attempt !== null,
    refetchInterval: journalRefetchInterval(attempt?.status) ? 10_000 : false,
    refetchIntervalInBackground: false,
  });
  const files = useMemo(
    () => (listing.data ? sortFiles(flattenFileNodes(listing.data.nodes)) : []),
    [listing.data],
  );
  return { files, dir: listing.data?.runDir ?? null, listing };
};

/** "Files 5": what the page's attempt registered and the files it wrote. */
export const useFilesCount = (
  run: Pick<RunSummary, "projectId" | "experimentId" | "id">,
  attempt: Pick<ExecutionRecordSummary, "executionId" | "status"> | null,
  products: number,
): number | undefined => {
  const { files, listing } = useAttemptFiles(run, attempt);
  return listing.data ? products + files.length : undefined;
};

const kindOf = (asset: ManagedAssetResponse): string => {
  const type = asset.mediaType ?? "";
  if (type.startsWith("image/")) return "image";
  if (type.includes("json")) return "JSON";
  if (type.startsWith("text/")) return "text";
  return type.split("/").pop() ?? "";
};

const TextFile = ({
  run,
  executionId,
  path,
  live,
  line,
}: {
  run: RunSummary;
  executionId: string;
  path: string;
  live: boolean;
  line?: number | null;
}): JSX.Element => {
  const styles = useStyles();
  const read = useQuery({
    ...runFileTextQueryOptions(run.projectId, run.experimentId, run.id, executionId, path),
    refetchInterval: live ? 5000 : false,
    refetchIntervalInBackground: false,
  });
  const [element, setElement] = useState<HTMLPreElement | null>(null);
  useEffect(() => {
    if (!element || !line || !read.data) return;
    const height = Number.parseFloat(getComputedStyle(element).lineHeight) || 16;
    element.scrollTop = Math.max(0, (line - 3) * height);
  }, [element, line, read.data]);
  if (read.isPending) return <p className={styles.note}>Reading {path}…</p>;
  if (read.error)
    return (
      <p className={styles.note}>
        {path} could not be read:{" "}
        {read.error instanceof Error ? read.error.message : String(read.error)}
      </p>
    );
  return (
    <pre ref={setElement} className={styles.text}>
      {read.data || " "}
    </pre>
  );
};

/** A plugin's view of one attempt (MolVis, Molq), opened from a file's action. */
const PluginPane = ({
  run,
  attempt,
  dir,
  contribution,
  files,
  onOpenFile,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
  dir: string | null;
  contribution: RunViewContribution;
  files: FileMatchContext[];
  onOpenFile: (path: string) => void;
}): JSX.Element | null => {
  const styles = useStyles();
  const history = run.executionHistory;
  const runAttempt = useMemo(
    (): RunAttempt => ({
      projectId: run.projectId,
      experimentId: run.experimentId,
      runId: run.id,
      executionId: attempt.executionId,
      status: attempt.status,
      isLatest: history.at(-1)?.executionId === attempt.executionId,
      isRunResult: runResultExecution(history)?.execution.executionId === attempt.executionId,
      dir,
    }),
    [run, attempt, history, dir],
  );
  const host = useRunViewHost(runAttempt, onOpenFile, EMPTY);
  const View = contribution.Component;
  const matched = files
    .filter(
      (file) => contribution.files && matchesMatcher(contribution.files, { ...file, type: "file" }),
    )
    .map((file) => ({ ...file, type: "file" as const }));
  if (!host) return null;
  return (
    <div className={styles.plugin}>
      <LazySurface
        suspense={false}
        resetKey={`files:${contribution.id}:${run.id}:${attempt.executionId}`}
        loadingTitle={`Loading ${contribution.label}…`}
      >
        <RunViewHostProvider value={host}>
          <View attempt={runAttempt} files={matched} />
        </RunViewHostProvider>
      </LazySurface>
    </div>
  );
};
const EMPTY: ReadonlySet<string> = new Set();

const AttemptGroup = ({
  run,
  attempt,
  selected,
  onSelect,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
  selected: { executionId: string; path: string } | null;
  onSelect: (path: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const { files, listing } = useAttemptFiles(run, attempt);
  return (
    <section className={styles.group} aria-label={`Attempt ${attempt.executionId} files`}>
      <h2 className={styles.heading}>Attempt {attempt.executionId}</h2>
      {listing.isPending ? <p className={styles.earlier}>Listing files…</p> : null}
      <ul className={styles.list}>
        {files.map((file) => {
          const on =
            selected?.executionId === attempt.executionId && selected.path === file.relPath;
          return (
            <li key={file.relPath}>
              <Button
                size="small"
                appearance="subtle"
                aria-current={on ? "true" : undefined}
                className={mergeClasses(styles.file, on && styles.selected)}
                onClick={() => onSelect(file.relPath)}
              >
                <span className={styles.fileName}>{file.relPath}</span>
                <span className={styles.fileSize}>{formatSize(file.size)}</span>
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export interface RunFilesProps {
  run: RunSummary;
  /** The attempt the page shows. */
  attempt: ExecutionRecordSummary | null;
  focus: FilesFocus | null;
  /** Reveal a file in the workspace file manager (workspace-relative path). */
  onReveal: (path: string) => void;
}

type Shown =
  | { kind: "file"; executionId: string; path: string }
  | { kind: "product"; asset: ManagedAssetResponse }
  | { kind: "view"; executionId: string; view: string };

export const RunFiles = ({ run, attempt, focus, onReveal }: RunFilesProps): JSX.Element => {
  const styles = useStyles();
  const history = run.executionHistory;
  const executionId = attempt?.executionId ?? null;
  const outputs = useQuery({
    ...executionOutputsQueryOptions(run.projectId, run.experimentId, run.id, executionId ?? ""),
    enabled: executionId !== null,
  });
  const products = outputs.data?.assets ?? [];
  const page = useAttemptFiles(run, attempt);
  const earlier = attempt ? history.slice(0, history.indexOf(attempt)).reverse() : [];
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const [chosen, setChosen] = useState<Shown | null>(null);
  const contributionGeneration = useContributionGeneration();

  // A focus (Open log, a plugin action) opens its attempt and file once.
  useEffect(() => {
    if (!focus) return;
    if (focus.executionId !== executionId)
      setOpened((current) => new Set(current).add(focus.executionId));
    setChosen(
      focus.view
        ? { kind: "view", executionId: focus.executionId, view: focus.view }
        : { kind: "file", executionId: focus.executionId, path: focus.path ?? "" },
    );
  }, [focus, executionId]);

  const shownAttemptId =
    chosen && chosen.kind !== "product" ? chosen.executionId : (executionId ?? "");
  const shownAttempt = history.find((item) => item.executionId === shownAttemptId) ?? attempt;
  const shownFiles = useAttemptFiles(run, shownAttempt ?? null);
  // Nothing chosen: the page's attempt opens on its log.
  const fallback: Shown | null =
    executionId && page.files.length > 0
      ? { kind: "file", executionId, path: preferredLog(page.files) ?? "" }
      : null;
  // A file choice without a path (Open log) opens that attempt's log.
  const shown: Shown | null =
    chosen?.kind === "file" && !chosen.path
      ? { ...chosen, path: preferredLog(shownFiles.files) ?? "" }
      : (chosen ?? fallback);

  const contributions = useMemo(() => {
    void contributionGeneration;
    // Metrics draws the charts; the other run views open from a file.
    return listRunViewContributions().filter((item) => item.id !== "molplot" && item.files);
  }, [contributionGeneration]);
  const claimedBy = (path: string): RunViewContribution[] => {
    const file = shownFiles.files.find((item) => item.relPath === path);
    return file
      ? contributions.filter(
          (item) => item.files && matchesMatcher(item.files, { ...file, type: "file" }),
        )
      : [];
  };

  if (!attempt)
    return (
      <div className={styles.main}>
        <p className={styles.note}>No attempt yet: a run writes files once it runs.</p>
      </div>
    );

  const select = (owner: string, path: string): void =>
    setChosen({ kind: "file", executionId: owner, path });
  const selected =
    shown?.kind === "file" ? { executionId: shown.executionId, path: shown.path } : null;
  const fileOf =
    shown?.kind === "file"
      ? shownFiles.files.find((item) => item.relPath === shown.path)
      : undefined;
  const live = Boolean(shownAttempt && journalRefetchInterval(shownAttempt.status));
  const absolute = (path: string): string =>
    shownFiles.dir ? `${shownFiles.dir.replace(/^\/+|\/+$/g, "")}/${path}` : path;

  return (
    <div className={styles.root}>
      <nav className={styles.side} aria-label="Run files">
        {products.length > 0 ? (
          <section className={styles.group} aria-label="Products">
            <h2 className={styles.heading}>{products.length === 1 ? "Product" : "Products"}</h2>
            {products.map((asset) => (
              <Button
                size="small"
                key={asset.id}
                appearance="subtle"
                className={mergeClasses(
                  styles.product,
                  shown?.kind === "product" && shown.asset.id === asset.id && styles.selected,
                )}
                onClick={() => setChosen({ kind: "product", asset })}
              >
                <span className={styles.productName}>{asset.file ?? asset.title}</span>
                <span className={styles.productMeta}>
                  {[
                    formatSize(asset.size),
                    kindOf(asset),
                    `registered by ${asset.executionId ?? attempt.executionId}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </Button>
            ))}
          </section>
        ) : null}
        <AttemptGroup
          run={run}
          attempt={attempt}
          selected={selected}
          onSelect={(path) => select(attempt.executionId, path)}
        />
        {earlier.map((item) =>
          opened.has(item.executionId) ? (
            <AttemptGroup
              key={item.executionId}
              run={run}
              attempt={item}
              selected={selected}
              onSelect={(path) => select(item.executionId, path)}
            />
          ) : (
            <p key={item.executionId} className={styles.earlier}>
              Earlier attempt:{" "}
              <Link
                className={styles.inherit}
                onClick={() => setOpened((current) => new Set(current).add(item.executionId))}
              >
                Show {item.executionId} files
              </Link>
            </p>
          ),
        )}
      </nav>

      <section className={styles.main} aria-label="File">
        {shown?.kind === "product" ? (
          <>
            <div className={styles.head}>
              <h2 className={styles.name}>{shown.asset.file ?? shown.asset.title}</h2>
              <span className={styles.meta}>
                {[formatSize(shown.asset.size), kindOf(shown.asset)].filter(Boolean).join(" · ")}
              </span>
              <span className={styles.actions}>
                <Button size="small" as="a" href={assetsApi.downloadUrl(shown.asset.id)} download>
                  Download
                </Button>
              </span>
            </div>
            {(shown.asset.mediaType ?? "").startsWith("image/") ? (
              <img
                className={styles.image}
                src={assetsApi.downloadUrl(shown.asset.id)}
                alt={shown.asset.title}
              />
            ) : (
              <p className={styles.note}>{shown.asset.ref}</p>
            )}
          </>
        ) : shown?.kind === "view" && shownAttempt ? (
          (() => {
            const contribution = contributions.find((item) => item.id === shown.view);
            return contribution ? (
              <PluginPane
                run={run}
                attempt={shownAttempt}
                dir={shownFiles.dir}
                contribution={contribution}
                files={shownFiles.files}
                onOpenFile={(path) => select(shownAttempt.executionId, path)}
              />
            ) : (
              <p className={styles.note}>No plugin view here.</p>
            );
          })()
        ) : shown?.kind === "file" && shown.path ? (
          <>
            <div className={styles.head}>
              <h2 className={styles.name}>{shown.path}</h2>
              <span className={styles.meta}>
                {[formatSize(fileOf?.size), `attempt ${shown.executionId}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <span className={styles.actions}>
                {claimedBy(shown.path).map((contribution) => (
                  <Button
                    size="small"
                    key={contribution.id}
                    onClick={() =>
                      setChosen({
                        kind: "view",
                        executionId: shown.executionId,
                        view: contribution.id,
                      })
                    }
                  >
                    Open in {contribution.label}
                  </Button>
                ))}
                <CopyText run={run} executionId={shown.executionId} path={shown.path} />
                <Button size="small" onClick={() => onReveal(absolute(shown.path))}>
                  Reveal in file manager
                </Button>
              </span>
            </div>
            <TextFile
              key={`${shown.executionId}:${shown.path}`}
              run={run}
              executionId={shown.executionId}
              path={shown.path}
              live={live}
              line={focus?.line ?? null}
            />
          </>
        ) : (
          <p className={styles.note}>
            {page.listing.isPending ? "Listing files…" : `${attempt.executionId} wrote no files.`}
          </p>
        )}
      </section>
    </div>
  );
};

/** Copy a text file's contents (the read the viewer already holds). */
const CopyText = ({
  run,
  executionId,
  path,
}: {
  run: RunSummary;
  executionId: string;
  path: string;
}): JSX.Element => {
  const read = useQuery(
    runFileTextQueryOptions(run.projectId, run.experimentId, run.id, executionId, path),
  );
  return (
    <Button
      size="small"
      icon={<CopyRegular />}
      disabled={read.data === undefined}
      onClick={() => {
        void navigator.clipboard.writeText(read.data ?? "").then(
          () => toast.success(`Copied ${path}`),
          (error: unknown) => toast.error(`Could not copy ${path}`, String(error)),
        );
      }}
    >
      Copy
    </Button>
  );
};
