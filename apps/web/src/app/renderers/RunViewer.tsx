import { Button, Link, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import {
  ArrowExpandRegular,
  BoxRegular,
  Circle12Filled,
  DataLineRegular,
  DismissRegular,
  FolderRegular,
  GaugeRegular,
  HistoryRegular,
  OpenRegular,
  OptionsRegular,
  PlayCircleRegular,
  PulseRegular,
  PuzzlePieceRegular,
} from "@fluentui/react-icons";
import type { RunAttempt } from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQueryClient } from "@tanstack/react-query";
import { type JSX, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { activeWorkspace, itemFromRunSummary } from "@/app/compare/entries";
import { EmptyState, EntityPage } from "@/app/components/entity";
import { Breadcrumb } from "@/app/entities/Breadcrumb";
import { buildTrail } from "@/app/entities/breadcrumbTrail";
import { experimentPath } from "@/app/entities/paths";
import { LazySurface } from "@/app/layout/LazySurface";
import { usePreview } from "@/app/preview/PreviewContext";
import { RunAttemptsPanel } from "@/app/renderers/RunAttemptsPanel";
import { RunArtifacts } from "@/app/renderers/run/RunArtifacts";
import { RunAssets } from "@/app/renderers/run/RunAssetsPanel";
import { RunAttemptChip } from "@/app/renderers/run/RunAttemptChip";
import { RunMetrics } from "@/app/renderers/run/RunMetricsPanel";
import { ExecutionMonitor } from "@/app/renderers/run/RunMonitor";
import { type OpenInView, RunOverview } from "@/app/renderers/run/RunOverview";
import { RunParams } from "@/app/renderers/run/RunParams";
import { runResultExecution } from "@/app/renderers/run/runStory";
import { LOG_VIEW, METRICS_PLOT_VIEW, runTabOf } from "@/app/renderers/run/runTabs";
import { useRunViewHost, useRunViews } from "@/app/renderers/run/useRunViews";
import { type RunRendererProps, useRunViewer } from "@/app/renderers/useRunViewer";
import { RunEditorActions } from "@/app/runs/RunEditorActions";
import { runLabel } from "@/app/runs/runTitle";
import { confirmAndStopExecution } from "@/app/runs/stopExecution";
import { experimentWorkflowLabel } from "@/app/state/api";
import { statusSpec, toneColor } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { CompactRun } from "@/components/run/RunOutputView";
import { matchesMatcher } from "@/lib/file-type-discovery";
import { embedded, workbenchUrl } from "@/lib/mount";
import { knowledgeKeys } from "@/plugins/knowledge/queries";
import { isFigureFile } from "@/plugins/molplot/molplot-files";
import { useRunFacts } from "./run/RunOverview";
import { clockOf } from "./run/runStory";
import { overviewTiles, taskCounts } from "./run/runTasks";

const useStyles = makeStyles({
  page: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    minWidth: 0,
    minHeight: 0,
    flex: "1",
  },
  embedded: { height: "100dvh" },
  header: { paddingInline: tokens.spacingHorizontalL, paddingTop: tokens.spacingVerticalS },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  name: {
    minWidth: 0,
    maxWidth: "40%",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: tokens.fontSizeBase400,
    color: tokens.colorNeutralForeground1,
  },
  grow: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(3,minmax(0,1fr))",
    marginBlock: tokens.spacingVerticalS,
  },
  stat: {
    display: "flex",
    flexDirection: "column",
    borderLeft: `1px solid ${tokens.colorNeutralStroke2}`,
    paddingLeft: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground2,
  },
  value: {
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
    overflowWrap: "anywhere",
  },
});
function RunHeader({
  run,
  attempt,
  experiment,
  menu,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary | null;
  experiment?: string;
  menu: ReactNode;
}) {
  const styles = useStyles();
  const { tasks, definition, now } = useRunFacts(run, attempt);
  const tiles = overviewTiles(attempt, tasks, now);
  const counts = taskCounts(tasks);
  const wall = tiles.find((t) => t.key === "wall")?.value;
  const status = statusSpec(attempt?.status ?? run.status);
  const finished = clockOf(attempt?.finishedAt);
  const location = useLocation();
  const send = (type: string) =>
    window.parent.postMessage({ type, search: location.search }, window.location.origin);
  const side = embedded && window.parent !== window && window.name === "molab-side";
  return (
    <header className={styles.header}>
      <div className={styles.row}>
        <Circle12Filled aria-hidden color={toneColor(status.tone)} />
        <strong className={styles.name} title={runLabel(run)}>
          {runLabel(run)}
        </strong>
        <div className={styles.grow}>
          {experiment && (
            <Link
              href={workbenchUrl(experimentPath(run.projectId, run.experimentId))}
              target="_blank"
              rel="noopener"
            >
              {experiment}
            </Link>
          )}
        </div>
        {side && (
          <Tooltip content="Expand" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<ArrowExpandRegular />}
              onClick={() => send("molab.expand")}
            />
          </Tooltip>
        )}
        {embedded && (
          <Tooltip content="Open in molab" relationship="label">
            <Button
              as="a"
              appearance="subtle"
              size="small"
              icon={<OpenRegular />}
              href={workbenchUrl(location.pathname + location.search)}
              target="_blank"
              rel="noopener"
            />
          </Tooltip>
        )}
        {side && (
          <Tooltip content="Close" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<DismissRegular />}
              onClick={() => send("molab.close")}
            />
          </Tooltip>
        )}
      </div>
      <div className={styles.row}>
        <span className={styles.grow}>
          {[tiles[0]?.value, wall, finished && `finished ${finished}`].filter(Boolean).join(" · ")}
        </span>
        {menu}
      </div>
      <div className={styles.stats}>
        {[
          ["Tasks", `${counts.succeeded} / ${counts.total}`],
          ["Wall", wall],
          [
            "Varies",
            definition.varies.map(({ key, value }) => `${key} = ${value}`).join(", ") || "—",
          ],
        ].map(([label, value]) => (
          <div key={String(label)} className={styles.stat}>
            {label}
            <strong className={styles.value}>{value}</strong>
          </div>
        ))}
      </div>
    </header>
  );
}

export const RunViewer = (props: RunRendererProps): JSX.Element => {
  const ref = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState<boolean>();
  const styles = useStyles();
  useEffect(() => {
    const page = ref.current;
    if (!page) return;
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 640));
    observer.observe(page);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={embedded ? styles.embedded : styles.page}>
      {compact !== undefined && (
        <CompactRun.Provider value={compact}>
          <RunPage {...props} compact={compact} />
        </CompactRun.Provider>
      )}
    </div>
  );
};
function RunPage(props: RunRendererProps & { compact: boolean }) {
  const { compact } = props;
  const {
    run,
    project,
    experiment,
    workflow,
    selectedRunId,
    activeTab,
    setActiveTab,
    outputs,
    outputsError,
    selectedExecutionId,
    setSelectedExecutionId,
    logLine,
    attemptCount,
    inspectTask,
    setSelection,
  } = useRunViewer(props);
  useEffect(() => {
    if (embedded && run && experiment)
      window.parent.postMessage(
        { type: "molab.title", title: `${runLabel(run)} · ${experiment.name}` },
        window.location.origin,
      );
  }, [run, experiment]);
  const preview = usePreview();
  const queryClient = useQueryClient();
  const { confirm, dialog: confirmDialog } = useConfirm();

  // `?new=resume` (a Preview's Resume) opens New attempt with Resume chosen, once.
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get("new");
  const createRequest = mode === "resume" || mode === "initial" ? ({ mode } as const) : null;
  const startRun = () =>
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("new", "initial");
      return next;
    });
  const clearCreateRequest = useCallback(() => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("new");
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const compareWorkspace = activeWorkspace(props.snapshot.workspaces);
  // From the run page, Compare pins the attempt on screen rather than "latest".
  const compareEntry = useMemo(() => {
    if (!run || !compareWorkspace) return null;
    return {
      ...itemFromRunSummary(run, {
        workspaceKey: compareWorkspace.key,
        workspaceLabel: compareWorkspace.label,
        projectName: project?.name ?? run.projectId,
        experimentName: experiment?.name ?? run.experimentId,
      }),
      executionId: selectedExecutionId,
    };
  }, [run, compareWorkspace, project?.name, experiment?.name, selectedExecutionId]);

  // L14: plugin views get the page's attempt from the host, never choose it.
  const baseAttempt = useMemo((): RunAttempt | null => {
    if (!run || !selectedExecutionId) return null;
    const history = run.executionHistory;
    const execution = history.find((item) => item.executionId === selectedExecutionId);
    return {
      projectId: run.projectId,
      experimentId: run.experimentId,
      runId: run.id,
      executionId: selectedExecutionId,
      status: execution?.status ?? "pending",
      isLatest: history.at(-1)?.executionId === selectedExecutionId,
      isRunResult: runResultExecution(history)?.execution.executionId === selectedExecutionId,
      dir: null,
    };
  }, [run, selectedExecutionId]);
  const {
    tabs: runViewTabs,
    dir: attemptDir,
    rootFiles,
  } = useRunViews(
    baseAttempt,
    run?.path,
    compact || activeTab === METRICS_PLOT_VIEW ? METRICS_PLOT_VIEW : undefined,
  );
  const runAttempt = useMemo(
    () => (baseAttempt ? { ...baseAttempt, dir: attemptDir } : null),
    [baseAttempt, attemptDir],
  );
  const openAttemptPath = useCallback(
    (path: string) => {
      if (!attemptDir) return;
      const filePath = rootFiles.has(path) ? path : `${attemptDir.replace(/\/+$/, "")}/${path}`;
      setSelection({
        objectType: "workspace-file",
        objectId: filePath,
        filePath,
        fileKind: "text",
      });
    },
    [attemptDir, setSelection, rootFiles],
  );
  const runViewHost = useRunViewHost(runAttempt, openAttemptPath, rootFiles);

  if (!run) {
    return (
      <ErrorBar
        sentence="Run not found."
        explanation={`The workspace has no run with the identifier ${props.selection.objectId}.`}
      />
    );
  }

  const history = run.executionHistory;
  const attempt = history.find((item) => item.executionId === selectedExecutionId) ?? null;
  const scope = { runId: run.id, projectId: run.projectId, experimentId: run.experimentId };

  const openView = (value: string, focus: { line?: number } = {}): void => {
    setActiveTab(value);
    setSelection({
      objectType: "run",
      objectId: run.id,
      objectView: value === "overview" ? undefined : value,
      ...(selectedExecutionId &&
      ((props.selection.objectType === "run" &&
        props.selection.attemptId === selectedExecutionId) ||
        selectedExecutionId !== history.at(-1)?.executionId)
        ? { attemptId: selectedExecutionId }
        : {}),
      ...(focus.line ? { logLine: focus.line } : {}),
    });
  };
  const openIn = (file: { name: string; relPath: string }): OpenInView | null => {
    const view = runViewTabs.find(
      ({ contribution }) =>
        contribution.files && matchesMatcher(contribution.files, { ...file, type: "file" }),
    );
    if (view) return { value: view.contribution.id, label: view.contribution.label };
    return null;
  };
  const stop = (execution: (typeof history)[number]): void =>
    void confirmAndStopExecution({ run, execution, confirm, onStopped: props.onRefresh });

  const previewRun = (runId: string): void => {
    const sibling = props.snapshot.runs.find((item) => item.id === runId);
    preview.preview({
      kind: "run",
      runId,
      projectId: sibling?.projectId ?? run.projectId,
      experimentId: sibling?.experimentId ?? run.experimentId,
    });
  };
  // The contributed view that draws the metrics in full stays a tab; Metrics opens it.
  const plotTab = runViewTabs.find((tab) => tab.contribution.id === METRICS_PLOT_VIEW) ?? null;
  const startFirst = (
    <EmptyState
      title="No attempts yet"
      action={
        <Button appearance="primary" onClick={startRun}>
          Start run
        </Button>
      }
    />
  );
  const shownTab = compact ? activeTab : runTabOf(activeTab);

  const attemptMenu = (
    <RunAttemptChip
      history={run.executionHistory}
      selected={selectedExecutionId}
      onSelect={setSelectedExecutionId}
    />
  );
  const tabs = [
    {
      value: "overview",
      label: "Overview",
      icon: PulseRegular,
      content: (
        <RunOverview
          compact={compact}
          figures={plotTab?.files.filter(isFigureFile) ?? []}
          attemptMenu={attemptMenu}
          onStart={startRun}
          run={run}
          attempt={attempt}
          outputs={outputs}
          openIn={openIn}
          onOpenView={openView}
          onPreviewTask={(taskId) => inspectTask(taskId, run.id)}
          onPreviewRun={previewRun}
          onPreviewAsset={(assetId) => preview.preview({ kind: "asset", assetId })}
          onOpenKnowledge={(path) => setSelection({ objectType: "knowledge", objectId: path })}
        />
      ),
    },
    {
      value: "parameters",
      label: "Params",
      icon: OptionsRegular,
      content: (
        <RunParams
          run={run}
          assets={props.snapshot.assets}
          workflowLabel={experiment ? experimentWorkflowLabel(experiment) || null : null}
          onPreviewRun={(runId) => preview.preview({ kind: "run", ...scope, runId })}
          onPreviewAsset={(assetId) => preview.preview({ kind: "asset", assetId })}
        />
      ),
    },
    {
      value: "metrics",
      label: "Metrics",
      icon: DataLineRegular,
      content: (
        <RunMetrics
          run={run}
          attempt={attempt}
          outputs={outputs}
          plotView={
            plotTab
              ? {
                  label: plotTab.contribution.label,
                  onOpen: () => openView(plotTab.contribution.id),
                }
              : null
          }
          onPreviewRun={previewRun}
        />
      ),
    },
    {
      value: "monitor",
      label: "Monitor",
      icon: GaugeRegular,
      content: selectedExecutionId ? (
        <ExecutionMonitor
          key={`${run.id}:${selectedExecutionId}`}
          ids={[run.projectId, run.experimentId, run.id, selectedExecutionId]}
        />
      ) : (
        startFirst
      ),
    },
    {
      value: "artifacts",
      label: "Artifacts",
      icon: FolderRegular,
      content: (
        <RunArtifacts
          run={run}
          attempt={attempt}
          outputs={outputs}
          outputsError={outputsError}
          view={activeTab === LOG_VIEW ? "log" : "files"}
          onViewChange={(next) => openView(next === "log" ? LOG_VIEW : "artifacts")}
          onStart={startRun}
          logLine={activeTab === LOG_VIEW ? logLine : null}
          isRunResult={runAttempt?.isRunResult ?? false}
          onOpenFile={attemptDir ? openAttemptPath : undefined}
        />
      ),
    },
    {
      value: "assets",
      label: "Assets",
      icon: BoxRegular,
      content: (
        <RunAssets
          run={run}
          attempt={attempt}
          outputs={outputs}
          outputsError={outputsError}
          assets={props.snapshot.assets}
          onOpenAsset={(assetId) => setSelection({ objectType: "asset", objectId: assetId })}
        />
      ),
    },
    {
      value: "executions",
      label: "Attempts",
      icon: HistoryRegular,
      count: attemptCount,
      content: (
        <RunAttemptsPanel
          onStart={startRun}
          run={run}
          workflow={workflow}
          selectedExecutionId={selectedExecutionId}
          onSelectExecution={setSelectedExecutionId}
          onPreviewExecution={(executionId) =>
            preview.preview({ kind: "attempt", ...scope, executionId })
          }
          onInspectTask={inspectTask}
          outputs={outputs}
          onOpenArtifacts={() => openView("artifacts")}
          onPromoted={props.onRefresh}
          onOpenWorkflow={
            workflow
              ? () =>
                  setSelection({
                    objectType: "experiment",
                    objectId: workflow.experimentId,
                    experimentView: "workflow",
                  })
              : undefined
          }
        />
      ),
    },
    ...runViewTabs.map(({ contribution, files, count }, index) => {
      const View = contribution.Component;
      return {
        value: contribution.id,
        dividerBefore: index === 0,
        label: contribution.label,
        icon: contribution.icon ?? PuzzlePieceRegular,
        count: count ?? undefined,
        content:
          runAttempt && runViewHost ? (
            <LazySurface
              suspense={false}
              key={`${selectedRunId}:${selectedExecutionId ?? "none"}`}
              resetKey={`run-view:${contribution.id}:${selectedRunId}:${selectedExecutionId ?? "none"}`}
              loadingTitle={`Loading ${contribution.label}…`}
            >
              <RunViewHostProvider value={runViewHost}>
                <View attempt={runAttempt} files={files} />
              </RunViewHostProvider>
            </LazySurface>
          ) : null,
      };
    }),
  ];

  const primary = ["overview", METRICS_PLOT_VIEW, LOG_VIEW, "assets"];
  const compactTabs = () => {
    const items = tabs.flatMap((tab) =>
      tab.value === "artifacts" ? [tab, { ...tab, value: LOG_VIEW, label: "Logs" }] : [tab],
    );
    return [
      ...primary.flatMap((value) => items.filter((tab) => tab.value === value)),
      ...items.filter((tab) => !primary.includes(tab.value)),
    ].map((tab) => ({
      ...tab,
      menuOnly: !primary.includes(tab.value),
      label: tab.value === METRICS_PLOT_VIEW ? "Figures" : tab.label,
      count: undefined,
      dividerBefore: false,
    }));
  };
  return (
    <>
      <EntityPage
        afterTitle={
          compact ? (
            <RunHeader
              run={run}
              attempt={attempt}
              experiment={experiment?.name}
              menu={attemptMenu}
            />
          ) : embedded ? (
            <Breadcrumb items={buildTrail(props.selection, "projects", props.snapshot)} />
          ) : null
        }
        icon={PlayCircleRegular}
        title={runLabel(run)}
        actions={
          !embedded && (
            <RunEditorActions
              run={run}
              pageExecutionId={selectedExecutionId}
              compareEntry={compareEntry}
              onStop={stop}
              onCreated={(executionId) => {
                props.onRefresh();
                // The new attempt is the latest: the page follows it on Overview.
                void executionId;
                setActiveTab("overview");
                setSelection({ objectType: "run", objectId: run.id });
              }}
              onOpenLogs={() => openView(LOG_VIEW)}
              onHarvested={(path) => {
                void queryClient.invalidateQueries({ queryKey: knowledgeKeys.lists() });
                if (path) setSelection({ objectType: "knowledge", objectId: path });
              }}
              request={createRequest}
              onRequestHandled={clearCreateRequest}
            />
          )
        }
        activeTab={shownTab}
        onActiveTabChange={(value) => openView(value)}
        tabs={compact ? compactTabs() : tabs}
        tabsTrailing={compact || shownTab === "overview" ? undefined : attemptMenu}
      />
      {confirmDialog}
    </>
  );
}
