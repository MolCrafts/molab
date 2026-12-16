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
import { StatusBadge, StatusIcon } from "@/components/workbench/StatusBadge";
import { roleLabels } from "@/plugins/knowledge/research-ui";
import { METRICS_PLOT_VIEW } from "./runTabs";

/**
 * Run Overview: the shared `OverviewTemplate` with the run's workflow tasks as
 * its children. The lead is one verdict line — the status word in its colour,
 * what it is about, the elapsed time — and one line of evidence that expands
 * in place to the error and "Open in Logs at line N". The headline tiles, the
 * tasks by status, in dependency order and on the attempt's clock follow; the
 * dashboard holds this run among its siblings on the swept axis and, for a
 * success, what it registered. Then the task list, what needs attention and
 * the run's definition. Everything reads the attempt the page shows.
 */

import {
  ArrowSyncRegular,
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
import {
  CopyButton,
  DataTable,
  type DataTableColumn,
  DialLegend,
  formatSpan,
  type OverviewAttentionItem,
  type OverviewDefinitionRow,
  OverviewTemplate,
  ParamChip,
  SuccessDial,
  SweepChart,
} from "@/app/components/entity";
import { type ComparedRun, keyMetric, sweepOf } from "@/app/renderers/run/runCompare";
import {
  clockOf,
  clockWindow,
  errorLine,
  resultFigures,
  runVerdict,
} from "@/app/renderers/run/runStory";
import {
  overviewTiles,
  type RunTask,
  runAttention,
  runDefinition,
  runTasks,
  shortHash,
  structureReadout,
  taskClockRows,
  taskCounts,
} from "@/app/renderers/run/runTasks";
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
  line: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minHeight: "26px",
    minWidth: 0,
    "& > :last-child": { marginLeft: "auto", flexShrink: 0 },
    "& > :nth-child(2)": { minWidth: 0, overflowWrap: "anywhere" },
  },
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
  compactOutputs: { margin: 0, padding: 0, listStyleType: "none" },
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
  dial: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalL,
  },
  structure: {
    margin: "0",
    padding: "0",
    listStyleType: "none",
  },
  structureRow: {
    display: "flex",
    height: "24px",
    width: "100%",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  structureButton: {
    justifyContent: "flex-start",
    paddingInline: "0",
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
    borderRadius: tokens.borderRadiusMedium,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  structureStep: {
    width: "1rem",
    flexShrink: "0",
    textAlign: "right",
    fontFamily: tokens.fontFamilyMonospace,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  structureName: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground1,
  },
  structureQuiet: {
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  structureDuration: {
    width: "2.5rem",
    flexShrink: "0",
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  mono: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  truncatedMono: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  quiet: {
    color: tokens.colorNeutralForeground2,
  },
  taskStatus: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  figure: {
    fontVariantNumeric: "tabular-nums",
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
  compact?: boolean;
  figures?: readonly { name: string; relPath: string }[];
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
  size: string;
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
      name: asset.file ? basename(asset.file) : asset.title,
      size: formatBytes(asset.size),
      meta: asset.mediaType ?? "",
      assetId: asset.id,
      view: asset.file ? viewOf(asset.file) : null,
    })),
    // Records (execution.json, workflow.json) are molab's bookkeeping, not what the run produced.
    ...(outputs?.evidence ?? [])
      .filter((item) => item.kind !== "record")
      .map((item) => ({
        key: `evidence:${item.path}`,
        name: basename(item.path),
        size: formatBytes(item.size),
        meta: item.kind,
        assetId: null,
        view: viewOf(item.path),
      })),
  ];
};

const Outputs = ({
  compact,
  rows,
  onPreviewAsset,
  onOpenView,
}: {
  compact: boolean;
  rows: readonly OutputRow[];
  onPreviewAsset?: (assetId: string) => void;
  onOpenView?: RunOverviewProps["onOpenView"];
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ul className={compact ? layoutStyles.compactOutputs : layoutStyles.ul}>
      {rows.map((row) => {
        const Icon = row.view?.Icon;
        return (
          <li key={row.key} className={compact ? layoutStyles.line : layoutStyles.li}>
            <DocumentTextRegular aria-hidden className={layoutStyles.outputsIcon} />
            {!compact && row.assetId && onPreviewAsset ? (
              <Button
                appearance="transparent"
                type="button"
                onClick={() => row.assetId && onPreviewAsset(row.assetId)}
                className={layoutStyles.outputsIdentifier}
              >
                {row.name}
              </Button>
            ) : (
              <span className={compact ? undefined : layoutStyles.outputsIdentifier2}>
                {row.name}
              </span>
            )}
            <span className={compact ? undefined : layoutStyles.caption}>
              {compact ? row.size : [row.meta, row.size].filter(Boolean).join(" · ")}
            </span>
            {!compact && row.view && onOpenView ? (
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
            {!compact && row.assetId && (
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

const durationOf = (task: RunTask): string =>
  task.seconds === null ? "—" : formatSpan(task.seconds);

const startedOf = (task: RunTask): string =>
  task.start === null ? "—" : (clockOf(new Date(task.start).toISOString()) ?? "—");

/** The workflow as a list in dependency order; a number opens each step, its parallel tasks follow. */
const Structure = ({
  tasks,
  onPreviewTask,
}: {
  tasks: readonly RunTask[];
  onPreviewTask?: (taskId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ol aria-label="Tasks in dependency order" className={layoutStyles.structure}>
      {tasks.map((task, index) => {
        const opensStep = tasks[index - 1]?.level !== task.level;
        const row = (
          <>
            <span className={layoutStyles.structureStep}>{opensStep ? task.level + 1 : ""}</span>
            <StatusIcon status={task.status} />
            <span className={layoutStyles.structureName}>{task.label}</span>
            {task.executor ? (
              <span className={layoutStyles.structureQuiet}>{task.executor}</span>
            ) : null}
            <span className={layoutStyles.structureDuration}>{durationOf(task)}</span>
          </>
        );
        const title =
          task.upstream.length > 0
            ? `${task.label} · after ${task.upstream.join(", ")}`
            : task.label;
        return (
          <li key={task.id}>
            {onPreviewTask ? (
              <Button
                appearance="transparent"
                type="button"
                title={title}
                onClick={() => onPreviewTask(task.id)}
                className={mergeClasses(layoutStyles.structureRow, layoutStyles.structureButton)}
              >
                {row}
              </Button>
            ) : (
              <div title={title} className={layoutStyles.structureRow}>
                {row}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
};

const TaskName = ({ task }: { task: RunTask }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={layoutStyles.mono}>{task.label}</span>;
};

const TaskStatus = ({ task }: { task: RunTask }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span className={layoutStyles.taskStatus}>
      <StatusIcon status={task.status} />
      {STATUS[task.status].word}
      {task.reusedFrom ? <span className={layoutStyles.quiet}>from {task.reusedFrom}</span> : null}
    </span>
  );
};

const Figure = ({ children }: { children: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={layoutStyles.figure}>{children}</span>;
};

const TASK_COLUMNS: DataTableColumn<RunTask>[] = [
  { key: "task", header: "Task", cell: (task) => <TaskName task={task} /> },
  { key: "status", header: "Status", cell: (task) => <TaskStatus task={task} /> },
  { key: "executor", header: "Executor", cell: (task) => task.executor ?? "—" },
  { key: "started", header: "Started", cell: (task) => <Figure>{startedOf(task)}</Figure> },
  {
    key: "duration",
    header: "Duration",
    align: "right",
    cell: (task) => <Figure>{durationOf(task)}</Figure>,
  },
];

const Chips = ({ entries }: { entries: readonly { key: string; value: string }[] }): ReactNode => {
  const layoutStyles = useLayoutStyles();
  return entries.length === 0 ? (
    <span className={layoutStyles.quiet}>none</span>
  ) : (
    entries.map((entry) => (
      <ParamChip key={entry.key} name={`${entry.key} =`} value={entry.value} />
    ))
  );
};

const Note = ({ children }: { children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <p className={layoutStyles.runOverviewText2}>{children}</p>;
};

export function useRunFacts(run: RunSummary, attempt: ExecutionRecordSummary | null) {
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
  const tasks = useMemo(
    () => runTasks(graph, journal.data, attempt, now),
    [graph, journal.data, attempt, now],
  );
  const { siblings } = useRunSiblings(run);
  const definition = useMemo(() => {
    const self: ComparedRun = {
      id: run.id,
      title: runLabel(run),
      parameters: run.parameters ?? {},
      status: run.status,
    };
    return runDefinition(
      self,
      siblings.filter((sibling) => sibling.id !== run.id),
      tasks,
      history,
    );
  }, [run, siblings, tasks, history]);
  return { history, journal, graph, now, tasks, definition };
}

export const RunOverview = ({
  compact = false,
  figures: figureFiles = [],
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

  const { history, journal, graph, now, tasks, definition } = useRunFacts(run, attempt);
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
  const counts = useMemo(() => taskCounts(tasks), [tasks]);
  const clock = useMemo(() => taskClockRows(tasks, attempt), [tasks, attempt]);
  const succeeded = verdict.status === "succeeded";
  const outputsList = succeeded || compact ? outputRows(outputs, openIn) : [];

  const citations = useQuery(
    entityCitationsQueryOptions("run", run.projectId, run.experimentId, run.id),
  );
  const citedBy = citations.data ?? [];

  // The attempt's own error is the lead's verdict, expandable there; it is not repeated here.
  const attention: OverviewAttentionItem[] = runAttention(tasks, attempt, history)
    .filter((item) => compact || !attempt || item.key !== `attempt:${attempt.executionId}`)
    .map((item) => {
      const target = item.target;
      return {
        key: item.key,
        title: item.title,
        reason: item.reason,
        status: item.status,
        onSelect:
          target.kind === "task"
            ? onPreviewTask && (() => onPreviewTask(target.taskId))
            : onOpenView && (() => onOpenView("executions")),
      };
    });

  const rows: OverviewDefinitionRow[] = [
    { key: "varies", label: "Varies", value: <Chips entries={definition.varies} /> },
    { key: "constant", label: "Constant", value: <Chips entries={definition.constant} /> },
    {
      key: "workflow",
      label: "Workflow",
      value: definition.workflow ? (
        <span className={layoutStyles.truncatedMono} title={definition.workflow}>
          {definition.workflow}
        </span>
      ) : (
        <span className={layoutStyles.quiet}>—</span>
      ),
    },
    {
      key: "attempts",
      label: "Attempts",
      value:
        definition.attempts.length === 0 ? (
          <span className={layoutStyles.quiet}>none</span>
        ) : (
          definition.attempts.map((entry) => (
            <span key={entry} className={layoutStyles.mono}>
              {entry}
            </span>
          ))
        ),
    },
    ...(run.definitionHash
      ? [
          {
            key: "hash",
            label: "Definition hash",
            value: (
              <>
                <span className={layoutStyles.mono} title={run.definitionHash}>
                  {shortHash(run.definitionHash)}
                </span>
                <CopyButton value={run.definitionHash} label="definition hash" />
              </>
            ),
          },
        ]
      : []),
    ...(citedBy.length > 0
      ? [
          {
            key: "cited",
            label: "Cited by",
            value: citedBy.map((row) => (
              <Button
                key={row.path}
                appearance="transparent"
                size="small"
                type="button"
                title={`${row.role} · ${row.path}`}
                onClick={() => onOpenKnowledge?.(row.path)}
                className={layoutStyles.citedByText}
              >
                {row.title}
              </Button>
            )),
          },
        ]
      : []),
  ];

  const none =
    attempt !== null && journal.isPending ? (
      <Pending label="Reading the attempt's journal" />
    ) : (
      <Note>This attempt recorded no tasks.</Note>
    );
  const taskWord = `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`;

  return (
    <OverviewTemplate
      compact={compact}
      label="Run overview"
      lead={
        attempt ? (
          <Verdict
            attemptMenu={attemptMenu}
            run={run}
            attempt={attempt}
            verdict={verdict}
            onOpenView={onOpenView}
          />
        ) : null
      }
      tiles={overviewTiles(attempt, tasks, now)}
      dashboard={
        <>
          {!compact && <Siblings run={run} results={results} onPreviewRun={onPreviewRun} />}
          {compact && (
            <Section title="Figures" readout={String(figureFiles.length)}>
              {figureFiles.map(({ name, relPath }) => (
                <div className={layoutStyles.line} key={relPath}>
                  <DocumentTextRegular />
                  <Button
                    size="small"
                    appearance="transparent"
                    onClick={() => onOpenView?.(METRICS_PLOT_VIEW)}
                  >
                    {name}
                  </Button>
                  <span />
                </div>
              ))}
            </Section>
          )}
          {(compact || outputsList.length > 0) && (
            <Section title="Outputs" readout={compact ? String(outputsList.length) : undefined}>
              <Outputs
                compact={compact}
                rows={outputsList}
                onPreviewAsset={onPreviewAsset}
                onOpenView={onOpenView}
              />
            </Section>
          )}
          {compact && (
            <Section title="Knowledge" readout={String(citedBy.length)}>
              {citedBy.map((row) => (
                <div className={layoutStyles.line} key={row.path + row.role}>
                  <DocumentTextRegular />
                  <Button
                    appearance="transparent"
                    size="small"
                    onClick={() => onOpenKnowledge?.(row.path)}
                  >
                    {row.title}
                  </Button>
                  <span>{roleLabels[row.role]}</span>
                </div>
              ))}
            </Section>
          )}
        </>
      }
      status={{
        readout: tasks.length > 0 ? taskWord : undefined,
        children:
          tasks.length > 0 ? (
            <div className={layoutStyles.dial}>
              <SuccessDial counts={counts} />
              <DialLegend counts={counts} unit={["task", "tasks"]} />
            </div>
          ) : (
            none
          ),
      }}
      structure={{
        readout: structureReadout(tasks) ?? undefined,
        children:
          tasks.length > 0 ? <Structure tasks={tasks} onPreviewTask={onPreviewTask} /> : none,
      }}
      timeline={{
        readout: clockWindow(clock) ?? undefined,
        children:
          tasks.length > 0 ? <TaskClock rows={clock} onPreviewTask={onPreviewTask} /> : none,
      }}
      list={{
        title: "Tasks",
        readout: compact ? String(tasks.length) : tasks.length > 0 ? taskWord : undefined,
        action:
          !compact && onOpenView ? (
            <Button appearance="transparent" size="small" onClick={() => onOpenView("artifacts")}>
              Open Artifacts
            </Button>
          ) : undefined,
        children: compact ? (
          tasks.length ? (
            tasks.map((task) => (
              <div key={task.id} className={layoutStyles.line}>
                <StatusIcon status={task.status} />
                <span>{task.label}</span>
                <span>{durationOf(task)}</span>
              </div>
            ))
          ) : (
            none
          )
        ) : (
          <DataTable
            columns={TASK_COLUMNS}
            data={tasks}
            getRowKey={(task) => task.id}
            getRowLabel={(task) => `Open task ${task.label}`}
            getRowPreview={(task) => ({
              kind: "task",
              taskId: task.id,
              runId: run.id,
              projectId: run.projectId,
              experimentId: run.experimentId,
              ...(attempt ? { executionId: attempt.executionId } : {}),
            })}
            onRowActivate={onPreviewTask ? (task) => onPreviewTask(task.id) : undefined}
            empty={none}
          />
        ),
      }}
      attention={attention}
      definition={{
        readout: run.experimentRevisionId
          ? `revision ${shortHash(run.experimentRevisionId)}`
          : undefined,
        rows,
      }}
      empty={
        attempt ? undefined : (
          <EmptyState
            title="No attempts yet"
            action={
              <Button appearance="primary" onClick={onStart}>
                Start run
              </Button>
            }
          />
        )
      }
    />
  );
};
