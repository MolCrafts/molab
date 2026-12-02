import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ArrowDownloadRegular, OpenRegular } from "@fluentui/react-icons";
import { assetsApi } from "@/api";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { StatusBadge } from "@/components/workbench/StatusBadge";

/**
 * Run Overview (Figma L04-1…L04-4): level 2 is one verdict line — the status
 * word in its colour, what it is about, the elapsed time; level 3 is one line
 * of evidence that expands in place to the error and "Open in Logs at line N".
 * Then the attempt's tasks on a clock and one comparison chart: this run among
 * its siblings on the swept axis. A success adds what it registered. No
 * tallies, no cards. Everything reads the attempt the page shows.
 */

import {
  ArrowSyncRegular,
  BookOpenRegular,
  ChevronDownRegular,
  ChevronRightRegular,
  DocumentTextRegular,
  WindowConsoleRegular,
} from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import {
  type ComponentType,
  type JSX,
  type ReactNode,
  type SVGProps,
  useMemo,
  useState,
} from "react";
import type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
import { OverviewCanvas, SweepChart } from "@/app/components/entity";
import { type ComparedRun, keyMetric, sweepOf } from "@/app/renderers/run/runCompare";
import {
  clockWindow,
  errorLine,
  resultFigures,
  runVerdict,
  taskClock,
} from "@/app/renderers/run/runStory";
import { TaskClock } from "@/app/renderers/run/TaskClock";
import { useRunSiblings } from "@/app/renderers/run/useRunSiblings";
import { runLabel } from "@/app/runs/runTitle";
import { executionJournalQueryOptions, journalRefetchInterval } from "@/app/state/entityQueries";
import { useExecutionLog } from "@/app/state/executionLog";
import { isActiveStatus, STATUS } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { formatBytes } from "@/lib/format-bytes";
import { entityCitationsQueryOptions } from "@/plugins/knowledge/queries";
import { normalizeTaskGraph } from "@/plugins/workflow/flowgram-document";

const useLayoutStyles = makeStyles({
  menu: { marginInlineStart: "auto" },
  busy: {
    animationName: { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } },
    animationDuration: "2s",
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
    "@media (prefers-reduced-motion: reduce)": { animationName: "none" },
  },
  section: {
    minWidth: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalM,
    },
  },
  header: {
    display: "flex",
    minWidth: "0",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalM,
  },
  h2: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  identifier: {
    marginLeft: "auto",
    flexShrink: "0",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  icon: {
    width: "1rem",
    height: "1rem",
    color: tokens.colorNeutralForeground2,
  },
  verdictSection: {
    minWidth: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  verdictH2: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  text: {
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  verdictText: {
    marginLeft: "auto",
    flexShrink: "0",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
  verdictRow: {
    marginLeft: tokens.spacingHorizontalXXL,
    display: "flex",
    maxWidth: "100%",
    alignItems: "center",
    gap: "4px",
    borderRadius: tokens.borderRadiusMedium,
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  chevron: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: "0",
  },
  verdictLabel: {
    marginLeft: tokens.spacingHorizontalXXL,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    marginTop: tokens.spacingVerticalM,
    marginLeft: tokens.spacingHorizontalXXL,
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
  },
  verdictContent: {
    backgroundColor: tokens.colorStatusWarningBackground1,
  },
  verdictContent2: {
    backgroundColor: tokens.colorStatusDangerBackground1,
  },
  verdictRow2: {
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  detail: {
    minWidth: "0",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  },
  verdictRow3: {
    marginLeft: tokens.spacingHorizontalXXL,
    display: "flex",
    alignItems: "center",
    gap: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  verdictIcon: workbenchLayout.compactIcon,
  ul: {
    margin: 0,
    padding: 0,
    listStyleType: "none",
    maxWidth: "72rem",
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderBottomWidth: "1px",
      ...shorthands.borderColor(tokens.colorNeutralStroke2),
    },
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  li: {
    display: "flex",
    height: "1.75rem",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  outputsIcon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  outputsIdentifier: {
    justifyContent: "flex-start",
    flex: "0 1 36%",
    maxWidth: "16rem",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "left",
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  outputsIdentifier2: {
    flex: "0 1 36%",
    maxWidth: "16rem",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  outputsRow: {
    minWidth: 0,
    display: "flex",
    flexShrink: "0",
    alignItems: "center",
    gap: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  siblingsContent: {
    maxWidth: "44rem",
  },
  citedByRow: {
    display: "flex",
    minWidth: "0",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    rowGap: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  citedByRow2: workbenchLayout.inlineDetails,
  citedByText: {
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  runOverviewText2: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
});

/** A run view a file opens in: a plugin's tab, or Logs. */
export interface OpenInView {
  value: string;
  label: string;
  Icon?: ComponentType<SVGProps<SVGSVGElement>>;
}

export interface RunOverviewProps {
  onStart: () => void;
  attemptMenu: ReactNode;
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  /** That attempt's outputs (results, registered files, evidence). */
  outputs: ExecutionOutputsResponse | null;
  /** The view a file of this attempt opens in, if any claims it. */
  openIn?: (file: { name: string; relPath: string }) => OpenInView | null;
  onOpenView?: (view: string, focus?: { line?: number }) => void;
  onPreviewTask?: (taskId: string) => void;
  onPreviewRun?: (runId: string) => void;
  onPreviewAsset?: (assetId: string) => void;
  onOpenKnowledge?: (path: string) => void;
}

/** A section: its name, the one readout it exists for, then the body. No hairline, no box. */
const Section = ({
  title,
  readout,
  children,
}: {
  title: string;
  readout?: ReactNode;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section aria-label={title} className={layoutStyles.section}>
      <header className={layoutStyles.header}>
        <h2 className={layoutStyles.h2}>{title}</h2>
        {readout ? <span className={layoutStyles.identifier}>{readout}</span> : null}
      </header>
      {children}
    </section>
  );
};

const Pending = ({ label }: { label: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span role="status" aria-label={label}>
      <ArrowSyncRegular
        aria-hidden
        className={mergeClasses(layoutStyles.icon, layoutStyles.busy)}
      />
    </span>
  );
};

/** Level 2 and 3: the verdict line and its one line of evidence. */
const Verdict = ({
  run,
  attempt,
  attemptMenu,
  verdict,
  onOpenView,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
  attemptMenu: ReactNode;
  verdict: ReturnType<typeof runVerdict>;
  onOpenView?: RunOverviewProps["onOpenView"];
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [open, setOpen] = useState(false);
  const expandable = Boolean(verdict.error);
  // The run log is read only once the evidence is opened, to find the error's line.
  const log = useExecutionLog(run.projectId, run.experimentId, run.id, attempt.executionId, "run", {
    live: false,
    enabled: open && expandable,
  });
  const line = open ? errorLine(log.data?.text, verdict.error) : null;
  const tone = verdict.status === "none" ? null : STATUS[verdict.status].tone;
  const Chevron = open ? ChevronDownRegular : ChevronRightRegular;
  return (
    <section aria-label={verdict.headline} className={layoutStyles.verdictSection}>
      <div className={layoutStyles.row}>
        {verdict.status !== "none" ? <StatusBadge status={verdict.status} /> : null}
        <h2 className={layoutStyles.verdictH2}>
          {/* Icon OR text (retrofit R3): the glyph is the status; the label what it is about. */}
          <span className={layoutStyles.text}>
            {verdict.label ?? (verdict.status === "none" ? verdict.word : "")}
          </span>
        </h2>
        {verdict.elapsed ? (
          <span className={layoutStyles.verdictText}>{verdict.elapsed}</span>
        ) : null}
        <span className={layoutStyles.menu}>{attemptMenu}</span>
      </div>
      {verdict.evidence ? (
        expandable ? (
          <Button
            appearance="transparent"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className={layoutStyles.verdictRow}
          >
            <span className={layoutStyles.label}>{verdict.evidence}</span>
            <Chevron aria-hidden className={layoutStyles.chevron} />
          </Button>
        ) : (
          <p className={layoutStyles.verdictLabel}>{verdict.evidence}</p>
        )
      ) : null}
      {open && verdict.error ? (
        <div
          className={mergeClasses(
            layoutStyles.content,
            tone === "warning" ? layoutStyles.verdictContent : layoutStyles.verdictContent2,
          )}
        >
          <p className={layoutStyles.verdictRow2}>
            <StatusBadge status={verdict.status === "none" ? "failed" : verdict.status} />
            <span className={layoutStyles.detail}>{verdict.error}</span>
          </p>
          {onOpenView ? (
            <Button
              appearance="transparent"
              type="button"
              onClick={() => onOpenView("logs", line ? { line } : undefined)}
              className={layoutStyles.verdictRow3}
            >
              <WindowConsoleRegular aria-hidden className={layoutStyles.verdictIcon} />
              {line ? `Open in Logs at line ${line}` : "Open in Logs"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};

interface OutputRow {
  key: string;
  name: string;
  meta: string;
  assetId: string | null;
  view: OpenInView | null;
}

const basename = (path: string): string => path.split("/").filter(Boolean).pop() ?? path;

/** What a success registered and the evidence it left, each with where it opens. */
const outputRows = (
  outputs: ExecutionOutputsResponse | null,
  openIn: RunOverviewProps["openIn"],
): OutputRow[] => {
  const viewOf = (path: string): OpenInView | null =>
    /(^|\/)(run|stdout|stderr)\.log$/.test(path)
      ? { value: "logs", label: "Logs", Icon: WindowConsoleRegular }
      : (openIn?.({ name: basename(path), relPath: path }) ?? null);
  return [
    ...(outputs?.assets ?? []).map((asset) => ({
      key: `asset:${asset.id}`,
      name: basename(asset.file) || asset.title,
      meta: [asset.mediaType, formatBytes(asset.size)].filter(Boolean).join(" · "),
      assetId: asset.id,
      view: viewOf(asset.file),
    })),
    // Records (execution.json, workflow.json) are molab's bookkeeping, not what the run produced.
    ...(outputs?.evidence ?? [])
      .filter((item) => item.kind !== "record")
      .map((item) => ({
        key: `evidence:${item.path}`,
        name: basename(item.path),
        meta: [item.kind, formatBytes(item.size)].filter(Boolean).join(" · "),
        assetId: null,
        view: viewOf(item.path),
      })),
  ];
};

const Outputs = ({
  rows,
  onPreviewAsset,
  onOpenView,
}: {
  rows: readonly OutputRow[];
  onPreviewAsset?: (assetId: string) => void;
  onOpenView?: RunOverviewProps["onOpenView"];
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ul className={layoutStyles.ul}>
      {rows.map((row) => {
        const Icon = row.view?.Icon;
        return (
          <li key={row.key} className={layoutStyles.li}>
            <DocumentTextRegular aria-hidden className={layoutStyles.outputsIcon} />
            {row.assetId && onPreviewAsset ? (
              <Button
                appearance="transparent"
                type="button"
                onClick={() => row.assetId && onPreviewAsset(row.assetId)}
                className={layoutStyles.outputsIdentifier}
              >
                {row.name}
              </Button>
            ) : (
              <span className={layoutStyles.outputsIdentifier2}>{row.name}</span>
            )}
            <span className={layoutStyles.caption}>{row.meta}</span>
            {row.view && onOpenView ? (
              <Tooltip content={`Open in ${row.view.label}`} relationship="label">
                <Button
                  appearance="transparent"
                  type="button"
                  onClick={() => row.view && onOpenView(row.view.value)}
                  className={layoutStyles.outputsRow}
                >
                  {Icon ? <Icon aria-hidden /> : <OpenRegular aria-hidden />}
                </Button>
              </Tooltip>
            ) : null}
            {row.assetId && (
              <Tooltip content={`Download ${row.name}`} relationship="label">
                <Button
                  appearance="subtle"
                  size="small"
                  as="a"
                  download
                  href={assetsApi.downloadUrl(row.assetId)}
                  icon={<ArrowDownloadRegular />}
                />
              </Tooltip>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/** This run among its siblings, on the experiment's swept axis, by its key result. */
const Siblings = ({
  run,
  results,
  onPreviewRun,
}: {
  run: RunSummary;
  results: Record<string, unknown> | undefined;
  onPreviewRun?: (runId: string) => void;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const { siblings, loading } = useRunSiblings(run, { results: true });
  const sweep = useMemo(() => {
    const self: ComparedRun = {
      id: run.id,
      title: runLabel(run),
      parameters: run.parameters ?? {},
      status: run.executionHistory.at(-1)?.status ?? "pending",
      results: results ?? siblings.find((sibling) => sibling.id === run.id)?.results ?? null,
    };
    const others = siblings.filter((sibling) => sibling.id !== run.id);
    return sweepOf(self, others, keyMetric(self, others));
  }, [run, results, siblings]);
  if (!sweep) return loading ? <Pending label="Reading the sibling runs" /> : null;
  return (
    <Section
      title={`${sweep.metric} across ${sweep.axisKey}`}
      readout={`from ${sweep.siblingsWithResult} sibling ${sweep.siblingsWithResult === 1 ? "run" : "runs"}`}
    >
      <div className={layoutStyles.siblingsContent}>
        <SweepChart
          points={sweep.points}
          selfSeries={sweep.selfSeries}
          label={`This run's ${sweep.metric} among its siblings across ${sweep.axisKey}`}
          onPick={onPreviewRun}
        />
      </div>
    </Section>
  );
};

const CitedBy = ({
  run,
  onOpenKnowledge,
}: {
  run: RunSummary;
  onOpenKnowledge?: (path: string) => void;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const citations = useQuery(
    entityCitationsQueryOptions("run", run.projectId, run.experimentId, run.id),
  );
  const rows = citations.data ?? [];
  if (rows.length === 0) return null;
  return (
    <p className={layoutStyles.citedByRow}>
      <BookOpenRegular aria-hidden className={layoutStyles.chevron} />
      Cited by
      {rows.map((row, index) => (
        <span key={row.path} className={layoutStyles.citedByRow2}>
          <Button
            appearance="transparent"
            type="button"
            title={`${row.role} · ${row.path}`}
            onClick={() => onOpenKnowledge?.(row.path)}
            className={layoutStyles.citedByText}
          >
            {row.title}
          </Button>
          {index < rows.length - 1 ? <span aria-hidden>·</span> : null}
        </span>
      ))}
    </p>
  );
};

export const RunOverview = ({
  attemptMenu,
  onStart,
  run,
  attempt,
  outputs,
  openIn,
  onOpenView,
  onPreviewTask,
  onPreviewRun,
  onPreviewAsset,
  onOpenKnowledge,
}: RunOverviewProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const history = run.executionHistory;
  const journal = useQuery({
    ...executionJournalQueryOptions(
      run.projectId,
      run.experimentId,
      run.id,
      attempt?.executionId ?? "",
    ),
    enabled: attempt !== null,
    refetchInterval: journalRefetchInterval(attempt?.status),
  });
  // Before an attempt journals anything (queued), its tasks are the workflow's, all waiting.
  const graph = useMemo(() => {
    const journalled = journal.data ? normalizeTaskGraph(journal.data) : null;
    if (journalled && journalled.task_configs.length > 0) return journalled;
    if (!attempt || !isActiveStatus(attempt.status)) return journalled;
    try {
      const definition = run.workflowSource
        ? normalizeTaskGraph(JSON.parse(run.workflowSource))
        : null;
      return definition && definition.task_configs.length > 0
        ? {
            ...definition,
            task_configs: definition.task_configs.map(
              ({ status: _s, startedAt: _a, finishedAt: _b, ...task }) => task,
            ),
          }
        : journalled;
    } catch {
      return journalled;
    }
  }, [journal.data, run.workflowSource, attempt]);
  const now = useMemo(() => Date.now(), []);
  const results = outputs?.results as Record<string, unknown> | undefined;
  const figures = useMemo(() => resultFigures(results), [results]);
  const scoped = useMemo(
    () => ({
      ...run,
      executionHistory: attempt ? history.slice(0, history.indexOf(attempt) + 1) : [],
    }),
    [run, history, attempt],
  );
  const verdict = runVerdict(scoped, graph, now, figures);
  const rows = useMemo(() => taskClock(graph, attempt, now), [graph, attempt, now]);
  const succeeded = verdict.status === "succeeded";
  const outputsList = succeeded ? outputRows(outputs, openIn) : [];

  return (
    <OverviewCanvas>
      {attempt ? (
        <Verdict
          attemptMenu={attemptMenu}
          run={run}
          attempt={attempt}
          verdict={verdict}
          onOpenView={onOpenView}
        />
      ) : (
        <EmptyState
          title="No attempts yet"
          action={
            <Button appearance="primary" onClick={onStart}>
              Start run
            </Button>
          }
        />
      )}

      {attempt ? (
        <Section title="Tasks" readout={clockWindow(rows)}>
          {journal.isPending ? (
            <Pending label="Reading the attempt's journal" />
          ) : rows.length > 0 ? (
            <TaskClock rows={rows} onPreviewTask={onPreviewTask} />
          ) : (
            <p className={layoutStyles.runOverviewText2}>This attempt recorded no tasks.</p>
          )}
        </Section>
      ) : null}

      <Siblings run={run} results={results} onPreviewRun={onPreviewRun} />

      {outputsList.length > 0 ? (
        <Section title="Outputs">
          <Outputs rows={outputsList} onPreviewAsset={onPreviewAsset} onOpenView={onOpenView} />
        </Section>
      ) : null}

      <CitedBy run={run} onOpenKnowledge={onOpenKnowledge} />
    </OverviewCanvas>
  );
};
