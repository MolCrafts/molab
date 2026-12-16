import { Button } from "@fluentui/react-components";
import {
  BoxRegular,
  DataLineRegular,
  FolderRegular,
  GaugeRegular,
  HistoryRegular,
  OptionsRegular,
  PlayCircleRegular,
  PulseRegular,
  PuzzlePieceRegular,
} from "@fluentui/react-icons";
import type { RunAttempt } from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQueryClient } from "@tanstack/react-query";
import { type JSX, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { activeWorkspace, itemFromRunSummary } from "@/app/compare/entries";
import { EmptyState, EntityPage } from "@/app/components/entity";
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
import { useConfirm } from "@/components/ConfirmDialog";
import { matchesMatcher } from "@/lib/file-type-discovery";
import { knowledgeKeys } from "@/plugins/knowledge/queries";

export const RunViewer = (props: RunRendererProps): JSX.Element => {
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
  const { tabs: runViewTabs, dir: attemptDir, rootFiles } = useRunViews(baseAttempt, run?.path);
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
      ...(selectedExecutionId && selectedExecutionId !== history.at(-1)?.executionId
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
  const shownTab = runTabOf(activeTab);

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

  return (
    <>
      <EntityPage
        icon={PlayCircleRegular}
        title={runLabel(run)}
        actions={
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
        }
        activeTab={shownTab}
        onActiveTabChange={(value) => openView(value)}
        tabs={tabs}
        tabsTrailing={shownTab === "overview" ? undefined : attemptMenu}
      />
      {confirmDialog}
    </>
  );
};
