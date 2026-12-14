/**
 * The experiment page (Figma L03): views Overview · Runs (n) · Params ·
 * Workflow · Notebook, a rule, then Assets. Overview and Runs are the two
 * templates every entity level shares (`OverviewTemplate`, `ExploreTemplate`),
 * with runs as their children. The state's primary action and ⋯ sit at the
 * right of the editor tab row. The Runs filters live in the URL — the text
 * (`…/runs?filter=status:failed,interrupted`) and a parameter with one of its
 * values (`&param=alpha&value=2`) — so the Overview can open exactly the runs
 * it counts and a link keeps what was narrowed.
 */
import { makeStyles, tokens } from "@fluentui/react-components";
import {
  BeakerRegular,
  DocumentTextRegular,
  FlowRegular,
  LibraryRegular,
  OptionsRegular,
  PulseRegular,
  TableRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { experimentsApi } from "@/api";
import { activeNeedsAuth, shouldShowFailure } from "@/api/errors";
import { useCompareSet } from "@/app/compare";
import { activeWorkspace, itemFromRunSummary } from "@/app/compare/entries";
import { CreateRunDialog } from "@/app/components/CreateRunDialog";
import { EmptyState, EntityPage } from "@/app/components/entity";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { experimentPath } from "@/app/entities/paths";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { ExperimentStructures } from "@/app/renderers/ExperimentStructures";
import { experimentRunCompleteness } from "@/app/renderers/entityWorkbenchData";
import { ExperimentEditorActions } from "@/app/renderers/experiment/ExperimentEditorActions";
import { ExperimentOverview } from "@/app/renderers/experiment/ExperimentOverview";
import { ExperimentParams } from "@/app/renderers/experiment/ExperimentParams";
import { ExperimentRuns } from "@/app/renderers/experiment/ExperimentRunsPanel";
import { UnboundWorkflow } from "@/app/renderers/experiment/UnboundWorkflow";
import { runLabel } from "@/app/runs/runTitle";
import { isEditorDirty, useDirtyEditors } from "@/app/shell/dirtyEditors";
import { experimentWorkflowLabel } from "@/app/state/api";
import { useNavigationState } from "@/app/state/useNavigationState";
import { SweepDialog } from "@/app/sweep/SweepDialog";
import type { ExperimentView, RunSummary, ScopedRendererProps } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { WorkbenchOperationState } from "@/components/workbench";
import { parseTaskGraphIr } from "@/components/workflow/flowgram-document";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { ExperimentNotebook } from "@/plugins/knowledge/ExperimentNotebook";
import { isPluginEnabled, usePluginPreferencesGeneration } from "@/plugins/preferences";

const useLayoutStyles = makeStyles({
  emptyFrame: workbenchLayout.panelInset,
  scrollArea: {
    height: "100%",
    minHeight: "0",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

const WorkflowGraphViewer = lazy(() =>
  import("@/plugins/workflow/WorkflowGraphViewer").then((module) => ({
    default: module.WorkflowGraphViewer,
  })),
);

const VIEWS: readonly ExperimentView[] = [
  "overview",
  "runs",
  "parameters",
  "workflow",
  "notebook",
  "products",
];

export const ExperimentViewer = ({
  selection,
  snapshot,
  inspectorTarget,
  onInspectorTargetChange,
  onRefresh,
}: ScopedRendererProps<
  "projects" | "experiments" | "runs" | "workflows" | "workspaces"
>): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [sweepOpen, setSweepOpen] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const navigate = useNavigate();
  const preview = usePreview();
  const compare = useCompareSet();
  // `?run=new` (a Preview's New run) opens the dialog once, then leaves the URL.
  const [searchParams, setSearchParams] = useSearchParams();
  const [createRunOpen, setCreateRunOpen] = useState(false);
  useEffect(() => {
    if (searchParams.get("run") !== "new") return;
    setCreateRunOpen(true);
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("run");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);
  // Re-render when the user toggles the Workflow plugin in Settings.
  usePluginPreferencesGeneration();
  useContributionGeneration();

  const { setSelection } = useNavigationState(snapshot);
  const dirtyEditors = useDirtyEditors();
  const experimentId = selection.objectId;
  const experiment = snapshot.experiments.find((e) => e.id === experimentId);
  const projectId = experiment?.projectId || "";
  // A view this page does not have (an old link) opens the Overview.
  const askedView = selection.objectType === "experiment" ? selection.experimentView : undefined;
  const activeTab: ExperimentView = askedView && VIEWS.includes(askedView) ? askedView : "overview";

  const setEntityTab = useCallback(
    (value: string) => {
      const experimentView = (VIEWS as readonly string[]).includes(value)
        ? (value as ExperimentView)
        : "overview";
      setSelection({ objectType: "experiment", objectId: experimentId, experimentView });
    },
    [experimentId, setSelection],
  );

  const runs = useMemo(
    () => snapshot.runs.filter((r) => r.experimentId === experimentId),
    [snapshot.runs, experimentId],
  );
  const {
    query: scopeRuns,
    rows: scopeRows,
    truncated,
  } = useScopeRuns({ experimentId }, Boolean(experimentId) && activeTab === "overview");

  const compareScope = useMemo(() => {
    const ws = activeWorkspace(snapshot.workspaces);
    if (!ws) return null;
    return {
      workspaceKey: ws.key,
      workspaceLabel: ws.label,
      projectName: snapshot.projects.find((project) => project.id === projectId)?.name ?? projectId,
      experimentName: experiment?.name ?? experimentId,
    };
  }, [snapshot.workspaces, snapshot.projects, projectId, experiment?.name, experimentId]);

  const compareRuns = useCallback(
    (picked: readonly RunSummary[]) => {
      if (!compareScope) return;
      compare.addMany(picked.map((run) => itemFromRunSummary(run, compareScope)));
      navigate("/compare");
    },
    [compare, compareScope, navigate],
  );

  const filter = searchParams.get("filter") ?? "";
  const setFilter = (next: string): void =>
    setSearchParams(
      (previous) => {
        const params = new URLSearchParams(previous);
        if (next) params.set("filter", next);
        else params.delete("filter");
        return params;
      },
      { replace: true },
    );
  const parameter = searchParams.get("param");
  const parameterValue = searchParams.get("value");
  const setParameterFilter = (nextParameter: string | null, nextValue: string | null): void =>
    setSearchParams(
      (previous) => {
        const params = new URLSearchParams(previous);
        if (nextParameter) params.set("param", nextParameter);
        else params.delete("param");
        if (nextParameter && nextValue !== null) params.set("value", nextValue);
        else params.delete("value");
        return params;
      },
      { replace: true },
    );
  const openRuns = (next?: string): void => {
    const base = experimentPath(projectId, experimentId, "runs");
    navigate(next ? `${base}?${new URLSearchParams({ filter: next })}` : base);
  };

  const handleDelete = async (): Promise<void> => {
    if (!projectId) return;
    const confirmed = await confirm({
      title: `Delete experiment “${experiment?.name ?? "this experiment"}”?`,
      description: `Its ${runs.length} ${runs.length === 1 ? "run is" : "runs are"} removed with it.`,
      confirmLabel: "Delete experiment",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await experimentsApi.deleteExperiment(projectId, experimentId);
      onRefresh();
    } catch (error) {
      toast.error(
        "Could not delete the experiment.",
        error instanceof Error ? error.message : String(error),
      );
    }
  };

  if (!experiment || !projectId) {
    return (
      <ErrorBar
        sentence="Experiment not found."
        explanation={`The workspace has no experiment with the identifier ${experimentId}.`}
      />
    );
  }

  if (experiment.runsError) {
    return <ErrorBar sentence="Could not load runs." detail={experiment.runsError} />;
  }

  const workflow = snapshot.workflows.find((item) => item.experimentId === experiment.id);
  const workflowGraph = workflow?.graph ?? parseTaskGraphIr(experiment.workflowSource);
  // Every experiment has a workflow entry in the catalog; it is bound only if it has a graph or a locator.
  const hasWorkflow = Boolean(
    workflowGraph || experiment.workflowFile || experiment.workflowEntrypoint,
  );
  const workflowPluginEnabled = isPluginEnabled("workflow");
  const workflowSelection =
    workflowPluginEnabled && workflow && hasWorkflow
      ? { objectType: "workflow" as const, objectId: workflow.id, workflowId: workflow.id }
      : null;
  const { runsComplete } = experimentRunCompleteness(experiment, runs.length);
  const workflowDirty = isEditorDirty(dirtyEditors, experimentPath(projectId, experimentId));

  const needsAuth = activeNeedsAuth(snapshot.workspaces);
  const overviewError = shouldShowFailure(scopeRuns.error, {
    fetching: scopeRuns.isFetching,
    needsAuth,
  })
    ? scopeRuns.error instanceof Error
      ? scopeRuns.error.message
      : "Could not load experiment activity"
    : null;

  const previewRun = (run: RunSummary | string): void => {
    const target = typeof run === "string" ? runs.find((item) => item.id === run) : run;
    preview.preview({
      kind: "run",
      runId: typeof run === "string" ? run : run.id,
      projectId,
      experimentId,
      ...(target ? { label: runLabel(target) } : {}),
    });
  };

  const previewTargetOf = (runId: string): PreviewTarget => ({
    kind: "run",
    runId,
    projectId,
    experimentId,
  });
  const openRun = (runId: string): void => preview.open(previewTargetOf(runId));

  const overview = overviewError ? (
    <ErrorBar sentence="Could not load experiment activity." detail={overviewError} />
  ) : !runsComplete && runs.length === 0 ? (
    <WorkbenchOperationState
      kind="loading"
      density="compact"
      title="Loading runs…"
      skeletonRows={3}
    />
  ) : (
    <ExperimentOverview
      experiment={experiment}
      runs={runs}
      rows={scopeRows}
      partial={truncated || !runsComplete}
      hasWorkflow={hasWorkflow}
      taskLabels={(workflowGraph?.task_configs ?? []).map((task) => task.label || task.id)}
      onOpenRuns={openRuns}
      onPreviewRun={previewRun}
      onOpenRun={openRun}
      previewTargetOf={previewTargetOf}
      onOpenWorkflow={() => setEntityTab("workflow")}
      onNewRun={() => setCreateRunOpen(true)}
    />
  );

  const tabs = [
    {
      value: "overview",
      label: "Overview",
      icon: PulseRegular,
      content: overview,
    },
    {
      value: "runs",
      label: "Runs",
      icon: TableRegular,
      count: runs.length,
      content: (
        <ExperimentRuns
          runs={runs}
          experimentId={experimentId}
          filter={filter}
          onFilterChange={setFilter}
          parameter={parameter}
          value={parameterValue}
          onParameterChange={setParameterFilter}
          onNewRun={() => setCreateRunOpen(true)}
          onPreview={previewRun}
          onOpen={(run, background) =>
            preview.open({ kind: "run", runId: run.id, projectId, experimentId }, { background })
          }
          compareDisabledReason={
            compareScope ? null : "No served workspace to attribute these runs to."
          }
          onCompare={compareRuns}
          onChanged={onRefresh}
        />
      ),
    },
    {
      value: "parameters",
      label: "Params",
      icon: OptionsRegular,
      content: (
        <ExperimentParams
          onNewRun={() => setCreateRunOpen(true)}
          experiment={experiment}
          runs={runs}
          onSweep={() => setSweepOpen(true)}
        />
      ),
    },
    {
      value: "workflow",
      label: "Workflow",
      icon: FlowRegular,
      dirty: workflowDirty,
      content: workflowSelection ? (
        <Suspense
          fallback={
            <WorkbenchOperationState
              kind="loading"
              density="compact"
              title="Loading workflow…"
              skeletonRows={3}
            />
          }
        >
          <div className={layoutStyles.scrollArea}>
            <WorkflowGraphViewer
              selection={workflowSelection}
              snapshot={snapshot}
              inspectorTarget={inspectorTarget}
              onInspectorTargetChange={onInspectorTargetChange}
              onRefresh={onRefresh}
            />
          </div>
        </Suspense>
      ) : workflowPluginEnabled ? (
        <UnboundWorkflow
          projectName={snapshot.projects.find((item) => item.id === projectId)?.name ?? projectId}
          experimentName={experiment.name}
        />
      ) : (
        <div className={layoutStyles.emptyFrame}>
          <EmptyState title="Workflow viewer disabled" />
        </div>
      ),
    },
    {
      value: "notebook",
      label: "Notebook",
      icon: DocumentTextRegular,
      content: (
        <div className={layoutStyles.column}>
          <ExperimentNotebook
            hostPath={experiment.path}
            runs={snapshot.runs}
            onOpen={setSelection}
          />
        </div>
      ),
    },
    ...(runs.length > 0
      ? [
          {
            value: "products",
            dividerBefore: true,
            label: "Assets",
            icon: LibraryRegular,
            content: <ExperimentStructures runs={runs} />,
          },
        ]
      : []),
  ];

  return (
    <>
      <EntityPage
        icon={BeakerRegular}
        title={experiment.name}
        actions={
          <ExperimentEditorActions
            experiment={experiment}
            runs={runs}
            onNewRun={() => setCreateRunOpen(true)}
            onSweep={() => setSweepOpen(true)}
            onCompareAll={compareScope ? () => compareRuns(runs) : null}
            onDelete={() => void handleDelete()}
            onChanged={onRefresh}
          />
        }
        activeTab={activeTab}
        onActiveTabChange={setEntityTab}
        tabs={tabs}
      />
      {confirmDialog}
      <CreateRunDialog
        projectId={projectId}
        experimentId={experimentId}
        workflowFile={experimentWorkflowLabel(experiment)}
        open={createRunOpen}
        onOpenChange={setCreateRunOpen}
        trigger={null}
        onRunCreated={(runId) => {
          onRefresh();
          setSelection({ objectType: "run", objectId: runId });
        }}
      />
      <SweepDialog
        projectId={projectId}
        experimentId={experimentId}
        parameterSpace={experiment.parameterSpace}
        runs={runs}
        open={sweepOpen}
        onOpenChange={setSweepOpen}
        onCreated={() => {
          onRefresh();
          setEntityTab("runs");
        }}
      />
    </>
  );
};
