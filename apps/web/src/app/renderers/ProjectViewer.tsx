import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
/**
 * The project page: views Overview · Experiments (n) · Knowledge (n) · Assets.
 * Overview and Experiments are the two templates every level shares (the
 * Overview with experiments as its children, Explore over the experiments).
 * New experiment and ⋯ sit at the right of the editor tab row.
 */
import {
  AddRegular,
  BeakerRegular,
  BookRegular,
  BoxRegular,
  CopyRegular,
  CubeMultipleRegular,
  DataLineRegular,
  DocumentTextRegular,
  MapRegular,
  OpenRegular,
  PulseRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { experimentsApi, projectsApi } from "@/api";
import { activeNeedsAuth, shouldShowFailure } from "@/api/errors";
import { usePermissions } from "@/app/auth";
import { useCompareSet } from "@/app/compare";
import { activeWorkspace, itemFromWorkspaceRunRow } from "@/app/compare/entries";
import { CreateExperimentDialog } from "@/app/components/CreateExperimentDialog";
import { CreateRunDialog } from "@/app/components/CreateRunDialog";
import {
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
  EMPTY_COPY,
  EmptyState,
  EntityPage,
} from "@/app/components/entity";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { runPath } from "@/app/entities/paths";
import { usePreview } from "@/app/preview/PreviewContext";
import { projectSnapshotCompleteness } from "@/app/renderers/entityWorkbenchData";
import { ProjectMetrics } from "@/app/renderers/project/metrics/ProjectMetrics";
import { ProjectEditorActions } from "@/app/renderers/project/ProjectEditorActions";
import { ProjectExperiments } from "@/app/renderers/project/ProjectExperiments";
import { ProjectKnowledge } from "@/app/renderers/project/ProjectKnowledge";
import { ProjectOverview } from "@/app/renderers/project/ProjectOverview";
import { projectDocsOf } from "@/app/renderers/project/projectModel";
import { runsHref, type ScopeRun, scopeRunsOf } from "@/app/renderers/scopeStory";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { experimentWorkflowLabel } from "@/app/state/api";
import { projectAssetsQueryOptions } from "@/app/state/entityQueries";
import { useNavigationState } from "@/app/state/useNavigationState";
import type {
  ApiAssetResponse,
  ExperimentSummary,
  ProjectView,
  ScopedRendererProps,
} from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { WorkbenchOperationState } from "@/components/workbench";
import { formatRelative } from "@/lib/format";
import { formatBytes } from "@/lib/format-bytes";
import { useKnowledgeDocs } from "@/plugins/knowledge/useKnowledgeDocs";

const useLayoutStyles = makeStyles({
  caption: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  overlay: {
    position: "absolute",
    width: "1px",
    height: "1px",
    padding: "0",
    margin: "-1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    ...shorthands.borderWidth("0"),
  },
  label: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  projectViewerCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  projectViewerIdentifier: {
    display: "block",
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
    color: tokens.colorNeutralForeground2,
  },
  projectViewerCaption2: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

type ProjectRendererProps = ScopedRendererProps<
  "projects" | "experiments" | "runs" | "workflows" | "assets" | "workspaces"
>;

const VIEWS: readonly ProjectView[] = ["overview", "metrics", "experiments", "knowledge", "assets"];

const Muted = ({ children, mono }: { children: string; mono?: boolean }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span
      className={mergeClasses(layoutStyles.caption, mono ? layoutStyles.identifier : "")}
      title={children}
    >
      {children}
    </span>
  );
};

const assetExtra = (asset: ApiAssetResponse): Record<string, unknown> =>
  (asset.extra as Record<string, unknown> | undefined) ?? {};

export const ProjectViewer = ({
  selection,
  snapshot,
  onRefresh,
}: ProjectRendererProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { writeDeniedReason } = usePermissions();
  const experimentButton = useRef<HTMLButtonElement>(null);
  const experimentOpener = useRef<HTMLElement>(null);
  const created = useRef(false);
  const closed = useRef(false);
  const restoreExperimentFocus = useCallback(() => {
    if (!closed.current) return;
    const target = created.current ? experimentButton.current : experimentOpener.current;
    if (target?.isConnected) {
      target.focus();
      closed.current = false;
    }
  }, []);
  const registerExperimentButton = useCallback(
    (button: HTMLButtonElement | null) => {
      experimentButton.current = button;
      restoreExperimentFocus();
    },
    [restoreExperimentFocus],
  );
  const openExperimentDialog = () => {
    created.current = false;
    closed.current = false;
    experimentOpener.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setNewExperimentOpen(true);
  };
  const [newExperimentOpen, setNewExperimentOpen] = useState(false);
  const [createRunExperimentId, setCreateRunExperimentId] = useState<string | null>(null);
  const { setSelection } = useNavigationState(snapshot);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const navigate = useNavigate();
  const preview = usePreview();
  const compare = useCompareSet();

  const projectId = selection.objectId;
  const project = snapshot.projects.find((p) => p.id === projectId);
  const activeTab: ProjectView =
    selection.objectType === "project" ? (selection.projectView ?? "overview") : "overview";
  const knowledge = useKnowledgeDocs();

  const assetsQuery = useQuery({
    ...projectAssetsQueryOptions(projectId),
    enabled: Boolean(projectId),
  });
  // The run inventory, not the lazy snapshot: a project's runs load per experiment.
  const { query: inventory, rows, truncated } = useScopeRuns({ projectId }, Boolean(projectId));
  const needsAuth = activeNeedsAuth(snapshot.workspaces);

  const setProjectTab = useCallback(
    (value: string): void => {
      const projectView = (VIEWS as readonly string[]).includes(value)
        ? (value as ProjectView)
        : "overview";
      setSelection({ objectType: "project", objectId: projectId, projectView });
    },
    [projectId, setSelection],
  );

  const experiments = useMemo(
    () => snapshot.experiments.filter((e) => e.projectId === projectId),
    [snapshot.experiments, projectId],
  );
  const runs = useMemo(() => scopeRunsOf(rows, "experiment"), [rows]);
  const runsOf = useCallback(
    (experimentId: string): ScopeRun[] => runs.filter((run) => run.groupId === experimentId),
    [runs],
  );
  const openExperiment = (experimentId: string): void =>
    setSelection({ objectType: "experiment", objectId: experimentId });
  const previewExperiment = (experimentId: string): void =>
    preview.preview({ kind: "experiment", projectId, experimentId });
  const openRun = (run: WorkspaceRunRow): void => {
    void navigate(runPath(run.projectId, run.experimentId, run.id));
  };
  const openRuns = (filter?: string): void => {
    void navigate(runsHref(filter, projectId));
  };

  const compareAll = useMemo(() => {
    const ws = activeWorkspace(snapshot.workspaces);
    if (!ws || !project) return null;
    return () => {
      compare.addMany(rows.map((row) => itemFromWorkspaceRunRow(row, ws)));
      void navigate("/compare");
    };
  }, [snapshot.workspaces, project, compare, rows, navigate]);

  const deleteProject = async (): Promise<void> => {
    await projectsApi.deleteProject(projectId);
    onRefresh();
    setSelection(null);
  };

  const deleteExperiment = async (experiment: ExperimentSummary): Promise<void> => {
    const count = runsOf(experiment.id).length;
    const confirmed = await confirm({
      title: `Delete experiment “${experiment.name}”?`,
      description: `Its ${count} ${count === 1 ? "run is" : "runs are"} removed with it.`,
      confirmLabel: "Delete experiment",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await experimentsApi.deleteExperiment(experiment.projectId, experiment.id);
      onRefresh();
    } catch (error) {
      toast.error(
        "Could not delete the experiment.",
        error instanceof Error ? error.message : String(error),
      );
    }
  };

  const copy = (text: string, what: string): void => {
    void navigator.clipboard.writeText(text);
    toast(`Copied ${what}`);
  };

  if (!project) {
    return (
      <ErrorBar
        sentence="Project not found."
        explanation={`The workspace has no project with the identifier ${projectId}.`}
      />
    );
  }

  const completeness = projectSnapshotCompleteness(project, experiments, runs);

  const experimentRowActions = (experimentId: string): DataTableRowAction<unknown>[] => {
    const experiment = experiments.find((item) => item.id === experimentId);
    if (!experiment) return [];
    const workflow = snapshot.workflows.find((item) => item.experimentId === experiment.id);
    return [
      {
        id: "open",
        label: "Open experiment",
        onSelect: () => openExperiment(experiment.id),
      },
      {
        id: "new-run",
        label: "New run…",
        onSelect: () => setCreateRunExperimentId(experiment.id),
      },
      {
        id: "open-workflow",
        label: "Open workflow",
        disabled: !workflow,
        title: workflow ? undefined : "No workflow is bound to this experiment.",
        onSelect: () =>
          setSelection({
            objectType: "experiment",
            objectId: experiment.id,
            experimentView: "workflow",
          }),
      },
      {
        id: "copy-id",
        label: "Copy experiment id",
        onSelect: () => copy(experiment.id, "experiment id"),
      },
      {
        id: "delete",
        label: "Delete experiment…",
        destructive: true,
        separatorBefore: true,
        onSelect: () => void deleteExperiment(experiment),
      },
    ];
  };

  const assetFrom = (asset: ApiAssetResponse): JSX.Element => {
    const extra = assetExtra(asset);
    if (extra.originKind === "external")
      return <Muted mono>{`${asset.path} · ${extra.drift}`}</Muted>;
    if (extra.originKind !== "execution") return <Muted>imported</Muted>;
    const runId = typeof extra.runId === "string" ? extra.runId : null;
    const run = runId ? rows.find((item) => item.id === runId) : undefined;
    const label = run ? runLabel(run) : (runId ?? "execution");
    return run ? (
      <Button
        appearance="transparent"
        type="button"
        className={layoutStyles.projectViewerIdentifier}
        title={`Open ${label}`}
        onClick={(event) => {
          event.stopPropagation();
          void navigate(runPath(run.projectId, run.experimentId, run.id));
        }}
      >
        {label}
      </Button>
    ) : (
      <Muted mono>{label}</Muted>
    );
  };

  const assetColumns: DataTableColumn<ApiAssetResponse>[] = [
    {
      key: "icon",
      header: <span className={layoutStyles.overlay}>Kind</span>,
      cell: () => <DocumentTextRegular aria-hidden className={layoutStyles.icon} />,
    },
    {
      key: "name",
      flexible: true,
      header: "asset",
      cell: (asset) => (
        <span className={layoutStyles.label} title={asset.name}>
          {asset.name}
        </span>
      ),
    },
    {
      key: "type",
      header: "type",
      cell: (asset) => <Muted mono>{asset.kind}</Muted>,
    },
    {
      key: "size",
      header: "size",
      align: "right",
      cell: (asset) => {
        const size = assetExtra(asset).size;
        return (
          <span className={layoutStyles.projectViewerCaption2}>
            {typeof size === "number" ? formatBytes(size) : "—"}
          </span>
        );
      },
    },
    { key: "from", header: "from", cell: assetFrom },
    {
      key: "added",
      header: "added",
      align: "right",
      cell: (asset) => (
        <span className={layoutStyles.projectViewerCaption} title={asset.createdAt}>
          {formatRelative(asset.createdAt)}
        </span>
      ),
    },
  ];

  const assets = assetsQuery.data ?? [];
  const docs = projectDocsOf(knowledge.notes, [
    project.path,
    ...experiments.map((experiment) => experiment.path),
    ...rows.map((run) => run.path),
  ]);
  const knowledgeLoading = knowledge.loading && knowledge.notes.length === 0;
  const assetsError = shouldShowFailure(assetsQuery.error, {
    fetching: assetsQuery.isFetching,
    needsAuth,
  })
    ? assetsQuery.error instanceof Error
      ? assetsQuery.error.message
      : "Failed to load project assets"
    : null;

  const newExperiment = (
    <Button
      appearance="primary"
      icon={<AddRegular />}
      disabled={Boolean(writeDeniedReason)}
      title={writeDeniedReason ?? undefined}
      onClick={openExperimentDialog}
    >
      New experiment
    </Button>
  );
  const emptyExperimentAction =
    !experiments.length &&
    !project.experimentsError &&
    (activeTab === "experiments" || activeTab === "overview");
  const projectFailure = project.experimentsError ? (
    <ErrorBar
      sentence={`Could not load ${project.name}.`}
      explanation="The server could not return this project’s experiments."
      detail={project.experimentsError}
    />
  ) : null;
  const experimentsView =
    !completeness.experimentsComplete &&
    experiments.length === 0 &&
    (completeness.experimentCount ?? 0) > 0 ? (
      <WorkbenchOperationState kind="loading" title="Loading experiments…" skeletonRows={3} />
    ) : experiments.length === 0 ? (
      <EmptyState
        title={EMPTY_COPY.experiments.title}
        action={activeTab === "experiments" ? newExperiment : null}
      />
    ) : (
      <ProjectExperiments
        experiments={experiments}
        runs={runs}
        rows={rows}
        loading={inventory.isPending}
        onOpenExperiment={openExperiment}
        onPreviewExperiment={previewExperiment}
      />
    );

  const assetsView =
    assetsQuery.isPending || (needsAuth && assetsQuery.data === undefined) ? (
      <WorkbenchOperationState kind="loading" title="Loading project assets…" skeletonRows={5} />
    ) : assetsError ? (
      <ErrorBar sentence="Could not load project assets." detail={assetsError} />
    ) : (
      <DataTable
        columns={assetColumns}
        data={assets}
        getRowKey={(asset) => asset.id}
        getRowLabel={(asset) => `Asset ${asset.name}`}
        onRowActivate={(asset) => setSelection({ objectType: "asset", objectId: asset.id })}
        getRowPreview={(asset) => ({ kind: "asset", assetId: asset.id })}
        rowActions={(asset) => [
          {
            id: "open",
            label: "Open asset",
            icon: OpenRegular,
            onSelect: () => setSelection({ objectType: "asset", objectId: asset.id }),
          },
          {
            id: "copy-id",
            label: "Copy asset id",
            icon: CopyRegular,
            onSelect: () => copy(asset.id, "asset id"),
          },
        ]}
        empty={<EmptyState title={EMPTY_COPY.assets.title} />}
      />
    );

  const tabs = [
    {
      value: "overview",
      label: "Overview",
      icon: PulseRegular,
      content: (
        <ProjectOverview
          projectId={projectId}
          experiments={experiments}
          runs={runs}
          rows={rows}
          partial={truncated}
          loading={inventory.isPending}
          knowledgeCount={knowledgeLoading || knowledge.error ? null : docs.length}
          assetCount={assetsQuery.data ? assets.length : null}
          experimentActions={experimentRowActions}
          onOpenRuns={openRuns}
          onOpenRun={openRun}
          onPreviewExperiment={previewExperiment}
          onOpenExperiment={openExperiment}
          newExperiment={activeTab === "overview" ? newExperiment : null}
        />
      ),
    },
    {
      value: "metrics",
      label: "Metrics",
      icon: DataLineRegular,
      content: (
        <ProjectMetrics
          projectId={projectId}
          projectName={project.name}
          rows={rows}
          loading={inventory.isPending}
          writeDeniedReason={writeDeniedReason}
        />
      ),
    },
    {
      value: "experiments",
      label: "Experiments",
      icon: BeakerRegular,
      count: project.experimentsError
        ? undefined
        : (completeness.experimentCount ?? experiments.length),
      content: <div className={layoutStyles.column}>{experimentsView}</div>,
    },
    {
      value: "knowledge",
      label: "Knowledge",
      icon: BookRegular,
      count: knowledgeLoading || knowledge.error ? undefined : docs.length,
      content: (
        <ProjectKnowledge
          hostPath={project.path}
          docs={docs}
          loading={knowledgeLoading}
          error={knowledge.error}
          snapshot={snapshot}
          createDoc={(name, hostPath, input) => knowledge.createDoc(name, hostPath, input)}
          writeDeniedReason={writeDeniedReason}
          onOpenDoc={(relPath) => setSelection({ objectType: "knowledge", objectId: relPath })}
        />
      ),
    },
    {
      value: "assets",
      label: "Assets",
      icon: BoxRegular,
      count: project.experimentsError ? undefined : assets.length,
      content: <div className={layoutStyles.column}>{assetsView}</div>,
    },
  ];

  const createRunExperiment = createRunExperimentId
    ? experiments.find((experiment) => experiment.id === createRunExperimentId)
    : null;

  return (
    <>
      <EntityPage
        icon={CubeMultipleRegular}
        title={project.name}
        actions={
          <>
            <Tooltip content="Knowledge map" relationship="label">
              <Button
                icon={<MapRegular />}
                onClick={() =>
                  setSelection({
                    objectType: "project",
                    objectId: project.id,
                    pluginView: "relations",
                    pluginExplorer: "projects",
                  })
                }
                appearance="subtle"
                size="small"
              />
            </Tooltip>
            <ProjectEditorActions
              newExperiment={
                emptyExperimentAction || projectFailure ? null : (
                  <Tooltip content="New experiment" relationship="label">
                    <Button
                      appearance="subtle"
                      size="small"
                      icon={<AddRegular />}
                      disabled={Boolean(writeDeniedReason)}
                      onClick={openExperimentDialog}
                      ref={registerExperimentButton}
                    />
                  </Tooltip>
                )
              }
              projectId={project.id}
              projectName={project.name}
              experimentCount={completeness.experimentCount ?? experiments.length}
              runCount={completeness.runCount ?? runs.length}
              onOpenRuns={() => openRuns()}
              onCompareAll={compareAll}
              onDelete={deleteProject}
            />
          </>
        }
        activeTab={activeTab}
        onActiveTabChange={setProjectTab}
        tabs={projectFailure ? tabs.map((tab) => ({ ...tab, content: projectFailure })) : tabs}
      />
      <CreateExperimentDialog
        projectId={projectId}
        open={newExperimentOpen}
        onOpenChange={setNewExperimentOpen}
        onDialogClosed={() => {
          closed.current = true;
          restoreExperimentFocus();
        }}
        trigger={null}
        onExperimentCreated={() => {
          created.current = true;
          onRefresh();
        }}
      />
      {createRunExperiment && (
        <CreateRunDialog
          projectId={createRunExperiment.projectId}
          experimentId={createRunExperiment.id}
          workflowFile={experimentWorkflowLabel(createRunExperiment)}
          open
          trigger={null}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setCreateRunExperimentId(null);
          }}
          onRunCreated={(runId) => {
            onRefresh();
            setCreateRunExperimentId(null);
            setSelection({ objectType: "run", objectId: runId });
          }}
        />
      )}
      {confirmDialog}
    </>
  );
};
