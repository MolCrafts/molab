import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
/**
 * The project page (frames 211:6742, 213:6558): views Overview · Experiments N
 * · Knowledge N · Assets N. The editor tab row keeps one ⋯ menu (New
 * experiment, Open in Runs, Knowledge map, Copy project id, Delete project).
 */
import {
  BeakerRegular,
  BookRegular,
  BoxRegular,
  CopyRegular,
  CubeMultipleRegular,
  DataLineRegular,
  DocumentTextRegular,
  OpenRegular,
  PulseRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type JSX, useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { projectsApi, runsApi } from "@/api";
import { activeNeedsAuth, shouldShowFailure } from "@/api/errors";
import { ImportAssetDialog } from "@/app/assets/ImportAssetDialog";
import { usePermissions } from "@/app/auth";
import { CreateExperimentDialog } from "@/app/components/CreateExperimentDialog";
import { DataTable, type DataTableColumn, EmptyState, EntityPage } from "@/app/components/entity";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { runPath } from "@/app/entities/paths";
import { projectSnapshotCompleteness } from "@/app/renderers/entityWorkbenchData";
import { ProjectMetrics } from "@/app/renderers/project/metrics/ProjectMetrics";
import type { AttentionItem } from "@/app/renderers/project/overviewModel";
import { ProjectEditorActions } from "@/app/renderers/project/ProjectEditorActions";
import { ProjectExperiments } from "@/app/renderers/project/ProjectExperiments";
import { ProjectKnowledge } from "@/app/renderers/project/ProjectKnowledge";
import { ProjectOverview } from "@/app/renderers/project/ProjectOverview";
import { projectDocsOf } from "@/app/renderers/project/projectModel";
import { runsHref } from "@/app/renderers/scopeStory";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { projectAssetsQueryOptions, runKeys } from "@/app/state/entityQueries";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { ApiAssetResponse, ProjectView, ScopedRendererProps } from "@/app/types";
import { CommandBlock } from "@/components/CommandBlock";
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
  identifier: { fontFamily: tokens.fontFamilyMonospace },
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
  quiet: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  runLink: {
    display: "block",
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorBrandForeground1,
    "&:hover": { textDecorationLine: "underline" },
  },
  icon: { width: "1rem", height: "1rem", color: tokens.colorNeutralForeground2 },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    overflow: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  emptyAssets: {
    display: "grid",
    justifyItems: "start",
    rowGap: tokens.spacingVerticalM,
    maxWidth: "36rem",
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  emptyTitle: {
    margin: 0,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  emptyText: { margin: 0, color: tokens.colorNeutralForeground2 },
  stretch: { justifySelf: "stretch" },
  actions: { display: "flex", gap: tokens.spacingHorizontalS },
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
  const [newExperimentOpen, setNewExperimentOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const { setSelection } = useNavigationState(snapshot);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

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
  const { query: inventory, rows } = useScopeRuns({ projectId }, Boolean(projectId));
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
  const overviewExperiments = useMemo(
    () =>
      experiments.map((experiment) => ({
        id: experiment.id,
        name: experiment.name,
        created: experiment.updatedAt,
      })),
    [experiments],
  );
  const openExperiment = (experimentId: string): void =>
    setSelection({ objectType: "experiment", objectId: experimentId });
  const openRun = (run: WorkspaceRunRow, view?: string): void => {
    void navigate(runPath(run.projectId, run.experimentId, run.id, view));
  };
  const openRunById = (runId: string): void => {
    const run = rows.find((row) => row.id === runId);
    if (run) openRun(run);
  };
  const openRuns = (filter?: string): void => {
    void navigate(runsHref(filter, projectId));
  };

  const refreshRuns = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: runKeys.all }),
      queryClient.invalidateQueries({ queryKey: ["workspace-runs"] }),
    ]);
  };
  const resolve = async (items: readonly AttentionItem[]): Promise<void> => {
    const results = await Promise.allSettled(
      items.map((item) =>
        runsApi.resolveRun(item.run.projectId, item.run.experimentId, item.run.id),
      ),
    );
    const failed = results.filter((result) => result.status === "rejected").length;
    await refreshRuns();
    if (failed > 0)
      toast.error(
        "Could not mark resolved.",
        failed === items.length
          ? "The server refused the change."
          : `${failed} of ${items.length} could not be marked resolved.`,
      );
    else toast(items.length === 1 ? "Marked resolved" : `Marked ${items.length} resolved`);
  };
  const reopen = async (item: AttentionItem): Promise<void> => {
    try {
      await runsApi.reopenRun(item.run.projectId, item.run.experimentId, item.run.id);
    } catch (error) {
      toast.error("Could not undo.", error instanceof Error ? error.message : String(error));
    }
    await refreshRuns();
  };

  const deleteProject = async (): Promise<void> => {
    await projectsApi.deleteProject(projectId);
    onRefresh();
    setSelection(null);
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

  const completeness = projectSnapshotCompleteness(project, experiments, []);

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
        className={layoutStyles.runLink}
        title={`Open ${label}`}
        onClick={(event) => {
          event.stopPropagation();
          openRun(run);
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
      header: "Asset",
      cell: (asset) => (
        <span className={layoutStyles.label} title={asset.name}>
          {asset.name}
        </span>
      ),
    },
    { key: "type", header: "Type", cell: (asset) => <Muted mono>{asset.kind}</Muted> },
    {
      key: "size",
      header: "Size",
      align: "right",
      cell: (asset) => {
        const size = assetExtra(asset).size;
        return (
          <span className={layoutStyles.quiet}>
            {typeof size === "number" ? formatBytes(size) : ""}
          </span>
        );
      },
    },
    { key: "from", header: "From", cell: assetFrom },
    {
      key: "added",
      header: "Added",
      align: "right",
      cell: (asset) => (
        <span className={layoutStyles.quiet} title={asset.createdAt}>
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
  const goalDoc = knowledge.notes.find(
    (note) => note.cls === "Goal" && note.hostPath === project.path,
  );
  const goal = goalDoc ? { title: goalDoc.title || goalDoc.name, relPath: goalDoc.relPath } : null;
  const openDoc = (relPath: string): void =>
    setSelection({ objectType: "knowledge", objectId: relPath });
  const knowledgeLoading = knowledge.loading && knowledge.notes.length === 0;
  const assetsError = shouldShowFailure(assetsQuery.error, {
    fetching: assetsQuery.isFetching,
    needsAuth,
  })
    ? assetsQuery.error instanceof Error
      ? assetsQuery.error.message
      : "Failed to load project assets"
    : null;

  const projectFailure = project.experimentsError ? (
    <ErrorBar
      sentence={`Could not load ${project.name}.`}
      explanation="The server could not return this project’s experiments."
      detail={project.experimentsError}
    />
  ) : null;
  const experimentsLoading =
    !completeness.experimentsComplete &&
    experiments.length === 0 &&
    (completeness.experimentCount ?? 0) > 0;
  const loadingExperiments = (
    <WorkbenchOperationState kind="loading" title="Loading experiments…" skeletonRows={3} />
  );
  const newExperiment = (): void => setNewExperimentOpen(true);

  const assetsView =
    assetsQuery.isPending || (needsAuth && assetsQuery.data === undefined) ? (
      <WorkbenchOperationState kind="loading" title="Loading project assets…" skeletonRows={5} />
    ) : assetsError ? (
      <ErrorBar sentence="Could not load project assets." detail={assetsError} />
    ) : assets.length === 0 ? (
      // States board, "Project · Assets, empty".
      <div className={layoutStyles.emptyAssets}>
        <h2 className={layoutStyles.emptyTitle}>No project assets</h2>
        <p className={layoutStyles.emptyText}>
          Project assets are files imported from outside, such as a starting structure or a force
          field. Run products stay with their experiment.
        </p>
        <CommandBlock
          className={layoutStyles.stretch}
          command={`molab asset import TITLE PATH -p ${project.name}`}
        />
        <div className={layoutStyles.actions}>
          <Button
            appearance="primary"
            disabled={Boolean(writeDeniedReason)}
            title={writeDeniedReason ?? undefined}
            onClick={() => setImportOpen(true)}
          >
            Import a file
          </Button>
        </div>
      </div>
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
        empty={<EmptyState title="No project assets" />}
      />
    );

  const tabs = [
    {
      value: "overview",
      label: "Overview",
      icon: PulseRegular,
      content: (
        <div className={layoutStyles.column}>
          {experimentsLoading ? (
            loadingExperiments
          ) : (
            <ProjectOverview
              projectName={project.name}
              experiments={overviewExperiments}
              rows={rows}
              loading={inventory.isPending}
              goal={goal}
              writeDeniedReason={writeDeniedReason}
              onOpenGoal={openDoc}
              onOpenRun={openRun}
              onOpenRunById={openRunById}
              onOpenRuns={openRuns}
              onOpenExperiment={openExperiment}
              onNewExperiment={newExperiment}
              onResolve={resolve}
              onReopen={reopen}
            />
          )}
        </div>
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
      content: (
        <div className={layoutStyles.column}>
          {experimentsLoading ? (
            loadingExperiments
          ) : (
            <ProjectExperiments
              experiments={experiments}
              rows={rows}
              loading={inventory.isPending}
              writeDeniedReason={writeDeniedReason}
              onOpenExperiment={openExperiment}
              onNewExperiment={newExperiment}
            />
          )}
        </div>
      ),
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
          onOpenDoc={openDoc}
        />
      ),
    },
    {
      value: "assets",
      label: "Assets",
      icon: BoxRegular,
      count: project.experimentsError || assetsQuery.data === undefined ? undefined : assets.length,
      content: <div className={layoutStyles.column}>{assetsView}</div>,
    },
  ];

  return (
    <>
      <EntityPage
        icon={CubeMultipleRegular}
        title={project.name}
        actions={
          <ProjectEditorActions
            projectId={project.id}
            projectName={project.name}
            experimentCount={completeness.experimentCount ?? experiments.length}
            runCount={rows.length}
            onNewExperiment={newExperiment}
            onOpenRuns={() => openRuns()}
            onOpenKnowledgeMap={() =>
              setSelection({
                objectType: "project",
                objectId: project.id,
                pluginView: "relations",
                pluginExplorer: "projects",
              })
            }
            onDelete={deleteProject}
          />
        }
        activeTab={activeTab}
        onActiveTabChange={setProjectTab}
        tabs={projectFailure ? tabs.map((tab) => ({ ...tab, content: projectFailure })) : tabs}
      />
      <CreateExperimentDialog
        projectId={projectId}
        open={newExperimentOpen}
        onOpenChange={setNewExperimentOpen}
        trigger={null}
        onExperimentCreated={() => onRefresh()}
      />
      <ImportAssetDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        projects={snapshot.projects}
        projectId={projectId}
        onImported={() => {
          void assetsQuery.refetch();
          onRefresh();
        }}
      />
    </>
  );
};
