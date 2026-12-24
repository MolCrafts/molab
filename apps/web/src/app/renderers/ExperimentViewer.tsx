/**
 * The experiment page: Overview · Metrics · Runs N · Parameters N · Workflow ·
 * Knowledge N · Assets N. The ⋯ menu sits at the right of the tab row.
 *
 * Compare is a mode of Metrics: `…/metrics?compare=a,b,c` shows only those
 * runs (see `compareInMetrics.ts`). The Runs narrowing lives in the URL too —
 * the filter text (`?filter=kind:train-monitor`), the status checkboxes
 * (`&status=failed,interrupted`), the Kind and System menus and the grouping
 * (`&group=kind`) — so the Overview and Parameters can open exactly the runs
 * they count, and a link keeps what was narrowed.
 */
import { Button, makeStyles } from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { experimentsApi } from "@/api";
import { AssetsTab } from "@/app/assets/AssetsTab";
import { usePermissions } from "@/app/auth";
import { CreateRunDialog } from "@/app/components/CreateRunDialog";
import { EmptyState, EntityPage } from "@/app/components/entity";
import { buildTrail } from "@/app/entities/breadcrumbTrail";
import { experimentPath, runPath } from "@/app/entities/paths";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { usePreview } from "@/app/preview/PreviewContext";
import { experimentRunCompleteness } from "@/app/renderers/entityWorkbenchData";
import { COMPARE_PARAM, comparedRunIds } from "@/app/renderers/experiment/compareInMetrics";
import { ExperimentEditorActions } from "@/app/renderers/experiment/ExperimentEditorActions";
import { ExperimentMetrics } from "@/app/renderers/experiment/ExperimentMetrics";
import { ExperimentOverview } from "@/app/renderers/experiment/ExperimentOverview";
import { ExperimentParams } from "@/app/renderers/experiment/ExperimentParams";
import { ExperimentRuns } from "@/app/renderers/experiment/ExperimentRunsPanel";
import { RecordJobDialog } from "@/app/renderers/experiment/RecordJobDialog";
import type { RunsNarrowing } from "@/app/renderers/experiment/RunsBar";
import { factsOf } from "@/app/renderers/experiment/runFacts";
import { UnboundWorkflow } from "@/app/renderers/experiment/UnboundWorkflow";
import { runLabel } from "@/app/runs/runTitle";
import { isEditorDirty, useDirtyEditors } from "@/app/shell/dirtyEditors";
import { experimentWorkflowLabel } from "@/app/state/api";
import { useNavigationState } from "@/app/state/useNavigationState";
import { liveStatus } from "@/app/status/vocabulary";
import { SweepDialog } from "@/app/sweep/SweepDialog";
import type { ExperimentView, RunSummary, ScopedRendererProps } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { ui } from "@/lib/ui-tokens";
import { ExperimentNotebook } from "@/plugins/knowledge/ExperimentNotebook";
import { isPluginEnabled, usePluginPreferencesGeneration } from "@/plugins/preferences";
import { parseTaskGraphIr } from "@/plugins/workflow/flowgram-document";

const useLayoutStyles = makeStyles({
  emptyFrame: workbenchLayout.panelInset,
});

const WorkflowGraphViewer = lazy(() =>
  import("@/plugins/workflow/WorkflowGraphViewer").then((module) => ({
    default: module.WorkflowGraphViewer,
  })),
);

const VIEWS: readonly ExperimentView[] = [
  "overview",
  "metrics",
  "runs",
  "parameters",
  "workflow",
  "knowledge",
  "assets",
];

/** URL params of the Runs narrowing; every other param is left alone. */
const NARROWING_PARAMS = {
  filter: "filter",
  statuses: "status",
  kind: "kind",
  system: "system",
  group: "group",
} as const;

const narrowingOf = (params: URLSearchParams): RunsNarrowing => ({
  filter: params.get("filter") ?? "",
  statuses: (params.get("status") ?? "").split(",").filter(Boolean),
  kind: params.get("kind"),
  system: params.get("system"),
  group: params.get("group"),
});

const narrowingSearch = (
  narrowing: Partial<RunsNarrowing>,
  base = new URLSearchParams(),
): URLSearchParams => {
  const params = new URLSearchParams(base);
  for (const [field, name] of Object.entries(NARROWING_PARAMS) as [keyof RunsNarrowing, string][]) {
    if (!(field in narrowing)) continue;
    const value = narrowing[field];
    const text = Array.isArray(value) ? value.join(",") : (value ?? "");
    if (text) params.set(name, String(text));
    else params.delete(name);
  }
  return params;
};

export const ExperimentViewer = ({
  selection,
  snapshot,
  inspectorTarget,
  onInspectorTargetChange,
  onRefresh,
}: ScopedRendererProps<
  "projects" | "experiments" | "runs" | "workflows" | "workspaces" | "assets"
>): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const { writeDeniedReason } = usePermissions();
  const [sweepOpen, setSweepOpen] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const navigate = useNavigate();
  const preview = usePreview();
  // `?run=new` (a Preview's New run) opens the dialog once, then leaves the URL;
  // `&inputs=` are the asset ids it starts with.
  const [searchParams, setSearchParams] = useSearchParams();
  const [createRunOpen, setCreateRunOpen] = useState(false);
  const [runInputs, setRunInputs] = useState("");
  useEffect(() => {
    if (searchParams.get("run") !== "new") return;
    setRunInputs(searchParams.get("inputs") ?? "");
    setCreateRunOpen(true);
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("run");
        next.delete("inputs");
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
  const projectName = snapshot.projects.find((item) => item.id === projectId)?.name ?? projectId;
  const assetProjects = useMemo(
    () => [{ id: projectId, name: projectName }],
    [projectId, projectName],
  );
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
  const facts = useMemo(() => factsOf(runs), [runs]);

  const narrowing = narrowingOf(searchParams);
  const setNarrowing = (next: Partial<RunsNarrowing>): void =>
    setSearchParams((previous) => narrowingSearch(next, previous), { replace: true });
  const openRuns = (next: Partial<RunsNarrowing> = {}): void => {
    const query = narrowingSearch(next).toString();
    const base = experimentPath(projectId, experimentId, "runs");
    navigate(query ? `${base}?${query}` : base);
  };

  const compared = activeTab === "metrics" ? comparedRunIds(searchParams) : [];
  const setCompared = (ids: readonly string[]): void =>
    setSearchParams(
      (previous) => {
        const params = new URLSearchParams(previous);
        if (ids.length > 0) params.set(COMPARE_PARAM, ids.join(","));
        else params.delete(COMPARE_PARAM);
        return params;
      },
      { replace: ids.length > 0 },
    );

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

  const previewRun = (run: RunSummary): void =>
    preview.preview({
      kind: "run",
      runId: run.id,
      projectId,
      experimentId,
      label: runLabel(run),
    });
  const openRun = (runId: string): void =>
    preview.open({ kind: "run", runId, projectId, experimentId });

  const live = liveStatus(facts.map((fact) => fact.status));
  const loadingRuns = !runsComplete && runs.length === 0;
  const loading = (
    <WorkbenchOperationState
      kind="loading"
      density="compact"
      title="Loading runs…"
      skeletonRows={ui.skeleton.compact}
    />
  );

  const tabs = [
    {
      value: "overview",
      label: "Overview",
      content: loadingRuns ? (
        loading
      ) : (
        <ExperimentOverview
          facts={facts}
          writeDeniedReason={writeDeniedReason}
          onOpenRuns={(status) => openRuns({ statuses: [status] })}
          onOpenRun={openRun}
          onResume={(fact) =>
            navigate(runPath(projectId, experimentId, fact.id, undefined, { create: "resume" }))
          }
          onOpenWorkflow={() => setEntityTab("workflow")}
          onRecordJob={() => setRecordOpen(true)}
          onChanged={onRefresh}
        />
      ),
    },
    {
      value: "runs",
      label: "Runs",
      content: loadingRuns ? (
        loading
      ) : (
        <ExperimentRuns
          runs={runs}
          facts={facts}
          narrowing={narrowing}
          onNarrowingChange={setNarrowing}
          experimentName={experiment.name}
          writeDeniedReason={writeDeniedReason}
          onPreview={previewRun}
          onOpen={(run) => openRun(run.id)}
          onChanged={onRefresh}
        />
      ),
    },
    {
      value: "metrics",
      label: "Metrics",
      content: loadingRuns ? (
        loading
      ) : (
        <ExperimentMetrics
          writeDeniedReason={writeDeniedReason}
          projectId={projectId}
          runs={runs}
          facts={facts}
          compared={compared}
          onCompareChange={setCompared}
        />
      ),
    },
    {
      value: "workflow",
      label: "Workflow",
      dirty: workflowDirty,
      content: workflowSelection ? (
        <Suspense
          fallback={
            <WorkbenchOperationState
              kind="loading"
              density="compact"
              title="Loading workflow…"
              skeletonRows={ui.skeleton.compact}
            />
          }
        >
          <WorkflowGraphViewer
            selection={workflowSelection}
            snapshot={snapshot}
            inspectorTarget={inspectorTarget}
            onInspectorTargetChange={onInspectorTargetChange}
            onRefresh={onRefresh}
          />
        </Suspense>
      ) : workflowPluginEnabled ? (
        <UnboundWorkflow
          projectName={projectName}
          experimentName={experiment.name}
          runCount={runs.length}
        />
      ) : (
        <div className={layoutStyles.emptyFrame}>
          <EmptyState title="Workflow viewer disabled" />
        </div>
      ),
    },
    {
      value: "parameters",
      label: "Parameters",
      content: (
        <ExperimentParams
          experiment={experiment}
          runs={runs}
          facts={facts}
          writeDeniedReason={writeDeniedReason}
          onGroupRuns={(key) => openRuns({ group: key })}
          onFilterRuns={(filter) => openRuns({ filter })}
          onOpenRun={openRun}
          onSweep={() => setSweepOpen(true)}
        />
      ),
    },
    {
      value: "knowledge",
      label: "Knowledge",
      content: (
        <ExperimentNotebook hostPath={experiment.path} runs={snapshot.runs} onOpen={setSelection} />
      ),
    },
    {
      value: "assets",
      label: "Assets",
      content: (
        <AssetsTab
          projects={assetProjects}
          experimentId={experimentId}
          experiments={[experiment]}
          writeDeniedReason={writeDeniedReason}
          empty={<EmptyState title="Its runs have registered no files" />}
          onSelect={setSelection}
        />
      ),
    },
  ];

  return (
    <>
      <EntityPage
        title={experiment.name}
        trail={buildTrail(selection, "projects", snapshot).slice(0, -1)}
        status={live && <StatusBadge status={live} />}
        primary={
          <Button
            appearance="primary"
            icon={<AddRegular />}
            disabled={Boolean(writeDeniedReason)}
            onClick={() => setCreateRunOpen(true)}
          >
            New run
          </Button>
        }
        actions={
          <ExperimentEditorActions
            experiment={experiment}
            onNewRun={() => setCreateRunOpen(true)}
            onSweep={() => setSweepOpen(true)}
            onDelete={() => void handleDelete()}
          />
        }
        activeTab={activeTab}
        onActiveTabChange={setEntityTab}
        tabs={tabs}
      />
      {confirmDialog}
      <RecordJobDialog
        open={recordOpen}
        onOpenChange={setRecordOpen}
        projectName={projectName}
        experimentName={experiment.name}
      />
      <CreateRunDialog
        key={runInputs}
        initialInputs={runInputs}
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
