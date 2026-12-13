/**
 * Run Artifacts: what the attempt on the page wrote. Files — each task's
 * short results and previewable files, then the attempt's file tree with a
 * preview beside it. Log — the attempt's `run.log`, `stdout` and `stderr` in
 * the log viewer; a log picked in the tree opens there.
 */

import { makeStyles, tokens } from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
import { ChoiceToggle } from "@/app/components/entity";
import { RunLogsPanel } from "@/app/renderers/RunLogsPanel";
import {
  failedTask,
  isFailureStatus,
  preferredFailureOutput,
} from "@/app/renderers/run/executionFailure";
import { RunExecutionOutputs } from "@/app/renderers/run/RunExecutionOutputs";
import { TaskProductList } from "@/app/renderers/run/TaskProductList";
import { taskProducts } from "@/app/renderers/run/taskProducts";
import { executionJournalQueryOptions, journalRefetchInterval } from "@/app/state/entityQueries";
import type { LogStream } from "@/app/state/executionLog";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { filePreviewPluginRegistry } from "@/lib/file-preview-plugins";
import { normalizeTaskGraph } from "@/plugins/workflow/flowgram-document";

const useLayoutStyles = makeStyles({
  root: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  header: {
    display: "flex",
    minHeight: "2.5rem",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    borderBottomStyle: "solid",
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomColor: tokens.colorNeutralStroke2,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  caption: {
    marginLeft: "auto",
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  log: {
    minHeight: "0",
    flex: "1",
  },
  files: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    overflow: "auto",
    padding: tokens.spacingHorizontalL,
  },
  tree: {
    minHeight: "24rem",
    flex: "1",
  },
});

export type ArtifactsView = "files" | "log";

const VIEWS: readonly { value: ArtifactsView; label: string }[] = [
  { value: "files", label: "Files" },
  { value: "log", label: "Log" },
];

export interface RunArtifactsProps {
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  outputs: ExecutionOutputsResponse | null;
  outputsError: string | null;
  view: ArtifactsView;
  onViewChange: (view: ArtifactsView) => void;
  /** Start the run's first attempt (the log view's empty state). */
  onStart: () => void;
  /** 1-based line the log opens at (`?line=`). */
  logLine?: number | null;
  /** This attempt holds the run's result, so what it registered are the run's products. */
  isRunResult?: boolean;
  /** Open one of the attempt's files (attempt-relative path) in the file view. */
  onOpenFile?: (path: string) => void;
}

export const RunArtifacts = ({
  run,
  attempt,
  outputs,
  outputsError,
  view,
  onViewChange,
  onStart,
  logLine = null,
  isRunResult = false,
  onOpenFile,
}: RunArtifactsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const executionId = attempt?.executionId ?? null;
  const journal = useQuery({
    ...executionJournalQueryOptions(run.projectId, run.experimentId, run.id, executionId ?? ""),
    enabled: executionId !== null,
    refetchInterval: journalRefetchInterval(attempt?.status),
  });
  const graph = useMemo(
    () => (journal.data ? normalizeTaskGraph(journal.data) : null),
    [journal.data],
  );
  const contributionGeneration = useContributionGeneration();
  const products = useMemo(() => {
    void contributionGeneration;
    return graph && executionId
      ? taskProducts(
          graph.task_configs,
          executionId,
          (name) => filePreviewPluginRegistry.getPluginForFile(name, name) !== null,
        )
      : [];
  }, [contributionGeneration, graph, executionId]);
  const [pinned, setPinned] = useState<{ executionId: string; path: string } | null>(null);
  const pinnedPath = pinned && pinned.executionId === executionId ? pinned.path : null;
  // A failed attempt opens on its evidence: the failed task's file, else stderr.
  const failure =
    attempt && isFailureStatus(attempt.status)
      ? preferredFailureOutput(failedTask(graph)?.id ?? null, outputs)
      : null;
  // The stream a log picked in the tree opens on; the log view remounts on it.
  const [stream, setStream] = useState<LogStream>("run");
  const openLog = (next: LogStream): void => {
    setStream(next);
    onViewChange("log");
  };

  return (
    <section aria-label="Artifacts" className={layoutStyles.root}>
      <header className={layoutStyles.header}>
        <ChoiceToggle label="Artifacts view" value={view} choices={VIEWS} onChange={onViewChange} />
        <p className={layoutStyles.caption}>
          {attempt ? `written by attempt ${attempt.executionId}` : "no attempt yet"}
        </p>
      </header>
      {view === "log" ? (
        <div className={layoutStyles.log}>
          <RunLogsPanel
            key={`${run.id}:${executionId ?? "none"}:${stream}`}
            onStart={onStart}
            execution={
              executionId
                ? {
                    projectId: run.projectId,
                    experimentId: run.experimentId,
                    runId: run.id,
                    executionId,
                  }
                : null
            }
            live={journalRefetchInterval(attempt?.status) !== false}
            defaultStream={stream}
            line={logLine}
            onOpenFile={onOpenFile}
          />
        </div>
      ) : (
        <div className={layoutStyles.files}>
          <TaskProductList
            products={products}
            activePath={pinnedPath}
            onOpen={(path) => executionId && setPinned({ executionId, path })}
          />
          <div className={layoutStyles.tree}>
            <RunExecutionOutputs
              fill
              assetGroupLabel={isRunResult ? "Run products" : "Registered by this attempt"}
              preferred={pinnedPath ? { kind: "file", path: pinnedPath } : failure}
              outputs={outputs}
              error={outputsError}
              projectId={run.projectId}
              experimentId={run.experimentId}
              runId={run.id}
              selectedExecutionId={executionId}
              onOpenLog={openLog}
            />
          </div>
        </div>
      )}
    </section>
  );
};
