import { FailureMessage } from "@/components/FailureMessage";
/**
 * Attempts view (Figma L04-7): one row per attempt, newest first — status · id ·
 * mode · based on · target · started · time · tasks reused / run. A click
 * previews the attempt (L12); a double-click or ↵ selects it for the page, and
 * every view then follows it. Below the list, what the page's attempt left:
 * its failure, products, files, workflow graph and executor.
 */

import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { useQueries, useQuery } from "@tanstack/react-query";
import { type JSX, type KeyboardEvent, useMemo, useState } from "react";
import type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
import { EmptyState, formatSpan, PropertyList } from "@/app/components/entity";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { listExecutionColumns, listExecutionDetails } from "@/app/registry";
import {
  failedTask,
  failureHeadline,
  failureRecovery,
  preferredFailureOutput,
} from "@/app/renderers/run/executionFailure";
import { RunExecutionOutputs } from "@/app/renderers/run/RunExecutionOutputs";
import { attemptSeconds, attemptTarget, clockOf } from "@/app/renderers/run/runStory";
import { TaskProductList } from "@/app/renderers/run/TaskProductList";
import { taskProducts } from "@/app/renderers/run/taskProducts";
import { PruneDialog } from "@/app/runs/PruneDialog";
import { executionJournalQueryOptions, journalRefetchInterval } from "@/app/state/entityQueries";
import { normalizeStatus, statusWord } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary, WorkflowSummary } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { normalizeTaskGraph } from "@/components/workflow/flowgram-document";
import type { TaskGraphJson } from "@/components/workflow/task-graph-ir";
import { WorkflowGraph } from "@/components/workflow/workflow-graph";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import type { ExecutionRowData } from "@/lib/contribution-types";
import { filePreviewPluginRegistry } from "@/lib/file-preview-plugins";

const useLayoutStyles = makeStyles({
  h3: {
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingBottom: "4px",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  emptyFrame: workbenchLayout.panelInset,
  scrollArea: {
    height: "100%",
    minHeight: "0",
    overflow: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  attempts: {
    ...resultTableLayout.table,
    minWidth: "44rem",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  tableRow: {
    height: "28px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  description: resultTableLayout.description,
  tableHeaderCell: {
    ...resultTableLayout.compact,
    height: "24px",
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: "0",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightRegular,
    whiteSpace: "nowrap",
  },
  runAttemptsPanelTableRow: {
    height: "24px",
    cursor: "default",
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("0"),
    color: tokens.colorNeutralForeground1,
  },
  runAttemptsPanelTableRow2: {
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  runAttemptsPanelTableRow3: workbenchLayout.selectedRunRow,
  runAttemptsPanelTableCell: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  runAttemptsPanelTableCell2: {
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground2,
  },
  runAttemptsPanelTableCell3: {
    fontVariantNumeric: "tabular-nums",
  },
  runAttemptsPanelTableCell4: {
    ...resultTableLayout.description,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXXXL,
    },
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalXXXL,
    paddingBottom: tokens.spacingVerticalXXL,
  },
  files: {
    display: "flex",
    height: "28rem",
    minHeight: "0",
    flexDirection: "column",
  },
  runAttemptsPanelContent: {
    minHeight: "0",
    flex: "1",
    paddingTop: tokens.spacingVerticalM,
  },
  workflow: {
    display: "flex",
    flexShrink: "0",
    flexDirection: "column",
  },
  runAttemptsPanelWorkflow: {
    height: "256px",
  },
  runAttemptsPanelWorkflow2: {
    minHeight: "0",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingBottom: "4px",
  },
  runAttemptsPanelH3: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  runAttemptsPanelCaption: {
    marginLeft: "auto",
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
  runAttemptsPanelContent2: {
    minHeight: "0",
    paddingTop: tokens.spacingVerticalM,
  },
  runAttemptsPanelContent3: {
    flex: "1",
  },
  workflowGraph: {
    height: "100%",
  },
  runAttemptsPanelCaption2: workbenchLayout.metadata,
  executor: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
  },
});

/** Same section head as the other run views: a name on a hairline. */
const SectionHead = ({ title }: { title: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <h3 className={layoutStyles.h3}>{title}</h3>;
};

const stringValue = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

const backendOf = (execution: ExecutionRecordSummary): string =>
  stringValue(execution.executor.backend) ?? stringValue(execution.executor.target) ?? "local";

const executionRow = (execution: ExecutionRecordSummary, runId: string): ExecutionRowData => ({
  executionId: execution.executionId,
  runId,
  status: execution.status,
  startedAt: execution.startedAt ?? execution.createdAt,
  finishedAt: execution.finishedAt,
  durationSeconds: null,
  schedulerJobId:
    stringValue(execution.executor.scheduler_job_id) ?? stringValue(execution.executor.job_id),
  backend: backendOf(execution),
  metadata: Object.fromEntries(
    Object.entries(execution.executor).map(([key, value]) => [
      key,
      typeof value === "string" ? value : JSON.stringify(value),
    ]),
  ),
});

/** "1 reused · 2 run", or "1 of 3" when not every task ran: what the attempt did. */
export const attemptTasksText = (graph: TaskGraphJson | null | undefined): string => {
  const tasks = graph?.task_configs ?? [];
  if (tasks.length === 0) return "—";
  const statuses = tasks.map((task) => normalizeStatus(task.status ?? "pending"));
  const reused = statuses.filter((status) => status === "cached").length;
  const done = statuses.filter((status) => status === "succeeded").length;
  if (reused > 0) return `${reused} reused · ${done} run`;
  return done === tasks.length ? `${done} run` : `${done} of ${tasks.length}`;
};

/** Module-level so TanStack re-runs it only when a journal changes. */
const combineJournals = (queries: readonly { data?: unknown }[]) =>
  queries.map((item) => (item.data ? normalizeTaskGraph(item.data as never) : null));

interface RunAttemptsPanelProps {
  onStart: () => void;
  run: RunSummary;
  workflow?: WorkflowSummary;
  /** The attempt the page shows. */
  selectedExecutionId: string | null;
  /** Make an attempt the page's (↵ / double-click). */
  onSelectExecution: (executionId: string) => void;
  /** Preview an attempt (single click). */
  onPreviewExecution: (executionId: string) => void;
  onInspectTask: (taskId: string, runId: string) => void;
  onOpenWorkflow?: () => void;
  outputs: ExecutionOutputsResponse | null;
  logsError: string | null;
  onPromoted?: () => void;
}

/** 22px rows (DS density): no cell padding beyond the gutter. */

export const RunAttemptsPanel = ({
  onStart,
  run,
  workflow,
  selectedExecutionId,
  onSelectExecution,
  onPreviewExecution,
  onInspectTask,
  onOpenWorkflow,
  outputs,
  logsError,
  onPromoted,
}: RunAttemptsPanelProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const history = run.executionHistory;
  const newestFirst = useMemo(() => [...history].reverse(), [history]);
  const journals = useQueries({
    queries: newestFirst.map((execution) => ({
      ...executionJournalQueryOptions(
        run.projectId,
        run.experimentId,
        run.id,
        execution.executionId,
      ),
      refetchInterval: journalRefetchInterval(execution.status),
    })),
    combine: combineJournals,
  });
  const selected = history.find((item) => item.executionId === selectedExecutionId) ?? null;
  const journal = useQuery({
    ...executionJournalQueryOptions(
      run.projectId,
      run.experimentId,
      run.id,
      selectedExecutionId ?? "",
    ),
    enabled: selectedExecutionId !== null,
    refetchInterval: journalRefetchInterval(selected?.status),
  });
  const graph = journal.data ? normalizeTaskGraph(journal.data) : null;
  const graphError = journal.error
    ? journal.error instanceof Error
      ? journal.error.message
      : "Failed to load execution workflow"
    : null;
  const graphLoading = journal.isLoading;
  const [pinned, setPinned] = useState<{ executionId: string; path: string } | null>(null);
  const pinnedPath =
    pinned && selected && pinned.executionId === selected.executionId ? pinned.path : null;
  const contributionGeneration = useContributionGeneration();
  const products = useMemo(() => {
    void contributionGeneration;
    return graph && selected
      ? taskProducts(
          graph.task_configs,
          selected.executionId,
          (name) => filePreviewPluginRegistry.getPluginForFile(name, name) !== null,
        )
      : [];
  }, [contributionGeneration, graph, selected]);
  const taskFailure = failedTask(graph);
  const headline = selected
    ? failureHeadline({ status: selected.status, error: selected.error, task: taskFailure })
    : null;
  const failureSelection = headline
    ? preferredFailureOutput(taskFailure?.id ?? null, outputs)
    : null;
  const recovery = headline ? failureRecovery(failureSelection) : null;
  const row = selected ? executionRow(selected, run.id) : null;
  const columns = listExecutionColumns(row?.backend);
  const details = listExecutionDetails(row?.backend);

  if (history.length === 0) {
    return (
      <div className={layoutStyles.emptyFrame}>
        <EmptyState
          title="No attempts"
          action={
            <Button appearance="primary" onClick={onStart}>
              Start run
            </Button>
          }
        />
      </div>
    );
  }

  const onRowKey = (event: KeyboardEvent<HTMLTableRowElement>, executionId: string): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      // ↑↓ moves through the attempts and the Preview follows (focus stays in the table).
      event.preventDefault();
      const row =
        event.key === "ArrowDown"
          ? event.currentTarget.nextElementSibling
          : event.currentTarget.previousElementSibling;
      if (row instanceof HTMLElement) {
        row.focus();
        row.click();
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      onSelectExecution(executionId);
    } else if (event.key === " ") {
      event.preventDefault();
      onPreviewExecution(executionId);
    }
  };

  return (
    <div className={layoutStyles.scrollArea}>
      <Table aria-label="Attempts" className={layoutStyles.attempts}>
        <TableHeader>
          <TableRow className={layoutStyles.tableRow}>
            {["status", "attempt", "mode", "based on", "target", "started", "time", "tasks"].map(
              (heading) => (
                <TableHeaderCell
                  key={heading}
                  className={mergeClasses(
                    layoutStyles.tableHeaderCell,
                    heading === "tasks" && layoutStyles.description,
                  )}
                >
                  {heading}
                </TableHeaderCell>
              ),
            )}
            <TableHeaderCell className={layoutStyles.tableHeaderCell}>
              <PruneDialog run={run} onPruned={onPromoted} />
            </TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {newestFirst.map((execution, index) => {
            const current = execution.executionId === selectedExecutionId;
            const seconds = attemptSeconds(execution);
            return (
              <TableRow
                key={execution.executionId}
                tabIndex={0}
                aria-selected={current}
                aria-label={`${execution.executionId} · ${statusWord(execution.status)}`}
                title="Click to preview · double-click or ↵ to show this attempt"
                onClick={() => onPreviewExecution(execution.executionId)}
                onDoubleClick={() => onSelectExecution(execution.executionId)}
                onKeyDown={(event) => onRowKey(event, execution.executionId)}
                className={mergeClasses(
                  layoutStyles.runAttemptsPanelTableRow,
                  layoutStyles.runAttemptsPanelTableRow2,
                  current && layoutStyles.runAttemptsPanelTableRow3,
                )}
              >
                <TableCell className={layoutStyles.tableHeaderCell}>
                  <StatusBadge status={execution.status} />
                </TableCell>
                <TableCell
                  className={mergeClasses(
                    layoutStyles.tableHeaderCell,
                    layoutStyles.runAttemptsPanelTableCell,
                  )}
                >
                  {execution.executionId}
                </TableCell>
                <TableCell className={layoutStyles.tableHeaderCell}>{execution.mode}</TableCell>
                <TableCell
                  className={mergeClasses(
                    layoutStyles.tableHeaderCell,
                    layoutStyles.runAttemptsPanelTableCell2,
                  )}
                >
                  {execution.basedOnExecutionId ?? "—"}
                </TableCell>
                <TableCell className={layoutStyles.tableHeaderCell}>
                  {attemptTarget(execution) ?? "local"}
                </TableCell>
                <TableCell
                  className={mergeClasses(
                    layoutStyles.tableHeaderCell,
                    layoutStyles.runAttemptsPanelTableCell3,
                  )}
                >
                  {clockOf(execution.startedAt ?? execution.createdAt) ?? "—"}
                </TableCell>
                <TableCell
                  className={mergeClasses(
                    layoutStyles.tableHeaderCell,
                    layoutStyles.runAttemptsPanelTableCell3,
                  )}
                >
                  {seconds === null ? "—" : formatSpan(seconds)}
                </TableCell>
                <TableCell
                  className={mergeClasses(
                    layoutStyles.tableHeaderCell,
                    layoutStyles.runAttemptsPanelTableCell4,
                  )}
                >
                  {attemptTasksText(journals[index])}
                </TableCell>
                <TableCell className={layoutStyles.tableHeaderCell} />
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {selected ? (
        <div className={layoutStyles.content}>
          {headline ? (
            <FailureMessage title="The attempt did not finish" explanation={recovery}>
              {headline}
            </FailureMessage>
          ) : null}

          <TaskProductList
            products={products}
            activePath={pinnedPath}
            onOpen={(path) => setPinned({ executionId: selected.executionId, path })}
          />

          <section aria-label="Files" className={layoutStyles.files}>
            <SectionHead title={`Files of ${selected.executionId}`} />
            <div className={layoutStyles.runAttemptsPanelContent}>
              <RunExecutionOutputs
                fill
                assetGroupLabel="Registered by this attempt"
                preferred={pinnedPath ? { kind: "file", path: pinnedPath } : failureSelection}
                outputs={outputs}
                error={logsError}
                projectId={run.projectId}
                experimentId={run.experimentId}
                runId={run.id}
                selectedExecutionId={selected.executionId}
              />
            </div>
          </section>

          <section
            aria-label="Workflow"
            className={mergeClasses(
              layoutStyles.workflow,
              graph
                ? layoutStyles.runAttemptsPanelWorkflow
                : layoutStyles.runAttemptsPanelWorkflow2,
            )}
          >
            <header className={layoutStyles.header}>
              <h3 className={layoutStyles.runAttemptsPanelH3}>Workflow</h3>
              {workflow && onOpenWorkflow ? (
                <Button
                  appearance="transparent"
                  type="button"
                  onClick={onOpenWorkflow}
                  className={layoutStyles.runAttemptsPanelCaption}
                >
                  Open definition
                </Button>
              ) : null}
            </header>
            <div
              className={mergeClasses(
                layoutStyles.runAttemptsPanelContent2,
                Boolean(graph) && layoutStyles.runAttemptsPanelContent3,
              )}
            >
              {graph ? (
                <WorkflowGraph
                  ir={graph}
                  height="100%"
                  className={layoutStyles.workflowGraph}
                  onNodeClick={(taskId) => onInspectTask(taskId, run.id)}
                />
              ) : graphError ? (
                <FailureMessage title="Could not load workflow">{graphError}</FailureMessage>
              ) : graphLoading ? (
                <WorkbenchOperationState
                  kind="loading"
                  density="compact"
                  title="Loading workflow…"
                  skeletonRows={3}
                />
              ) : (
                <p className={layoutStyles.runAttemptsPanelCaption2}>No workflow snapshot.</p>
              )}
            </div>
          </section>

          {columns.length > 0 && row ? (
            <section aria-label="Executor" className={layoutStyles.executor}>
              <SectionHead title="Executor" />
              <PropertyList
                entries={columns.map((column) => {
                  const Cell = column.Cell;
                  return { label: column.header, value: <Cell execution={row} /> };
                })}
              />
            </section>
          ) : null}
          {row
            ? details.map((detail) => {
                const Detail = detail.Component;
                return (
                  <section
                    key={detail.id}
                    aria-label={detail.title}
                    className={layoutStyles.executor}
                  >
                    <SectionHead title={detail.title} />
                    <Detail execution={row} runId={run.id} />
                  </section>
                );
              })
            : null}
        </div>
      ) : null}
    </div>
  );
};
