import { Button, makeStyles, tokens } from "@fluentui/react-components";
/**
 * The project page (frames 211:6742, 213:6558): views Overview · Experiments N
 * · Knowledge N · Assets N. The editor tab row keeps one ⋯ menu (New
 * experiment, Open in Runs, Knowledge map, Copy project id, Delete project).
 */
import { AddRegular, ArrowUploadRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQueryClient } from "@tanstack/react-query";
import { type JSX, useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { projectsApi } from "@/api";
import { AssetsTab } from "@/app/assets/AssetsTab";
import { ImportAssetDialog } from "@/app/assets/ImportAssetDialog";
import { usePermissions } from "@/app/auth";
import { CreateExperimentDialog } from "@/app/components/CreateExperimentDialog";
import { EmptyState, EntityPage } from "@/app/components/entity";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { experimentPath, KNOWLEDGE_MAP_VIEW, runPath, runsPath } from "@/app/entities/paths";
import { LazySurface } from "@/app/layout/LazySurface";
import { listEntityTabs } from "@/app/registry";
import { projectSnapshotCompleteness } from "@/app/renderers/entityWorkbenchData";
import { ProjectMetrics } from "@/app/renderers/project/metrics/ProjectMetrics";
import { ProjectEditorActions } from "@/app/renderers/project/ProjectEditorActions";
import { ProjectExperiments } from "@/app/renderers/project/ProjectExperiments";
import { ProjectKnowledge } from "@/app/renderers/project/ProjectKnowledge";
import { ProjectOverview } from "@/app/renderers/project/ProjectOverview";
import { projectDocsOf } from "@/app/renderers/project/projectModel";
import { runPresentationStatus } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { projectAssetsQueryOptions } from "@/app/state/entityQueries";
import { useNavigationState } from "@/app/state/useNavigationState";
import { liveStatus } from "@/app/status/vocabulary";
import type { ScopedRendererProps } from "@/app/types";
import { CommandBlock } from "@/components/CommandBlock";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";
import { useKnowledgeDocs } from "@/plugins/knowledge/useKnowledgeDocs";

const useLayoutStyles = makeStyles({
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
    maxWidth: ui.measure.text,
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
});

type ProjectRendererProps = ScopedRendererProps<
  "projects" | "experiments" | "runs" | "workflows" | "assets" | "workspaces"
>;

export const ProjectViewer = ({
  selection,
  snapshot,
  inspectorTarget,
  onInspectorTargetChange,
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
  const assetProjects = useMemo(() => (project ? [project] : []), [project]);
  const askedView =
    selection.objectType === "project" ? (selection.projectView ?? "overview") : "overview";
  const knowledge = useKnowledgeDocs();

  // The run inventory, not the lazy snapshot: a project's runs load per experiment.
  const { query: inventory, rows } = useScopeRuns({ projectId }, Boolean(projectId));

  const setProjectTab = useCallback(
    (projectView: string): void =>
      setSelection({ objectType: "project", objectId: projectId, projectView }),
    [projectId, setSelection],
  );

  const experiments = useMemo(
    () => snapshot.experiments.filter((e) => e.projectId === projectId),
    [snapshot.experiments, projectId],
  );
  const openExperiment = (experimentId: string): void =>
    setSelection({ objectType: "experiment", objectId: experimentId });
  const openRun = (run: WorkspaceRunRow, view?: string): void => {
    void navigate(runPath(run.projectId, run.experimentId, run.id, view));
  };
  const openRuns = (status?: string): void => {
    void navigate(runsPath({ projectId, ...(status ? { status } : {}) }));
  };

  const deleteProject = async (): Promise<void> => {
    await projectsApi.deleteProject(projectId);
    onRefresh();
    setSelection(null);
  };

  if (!project) {
    return (
      <ErrorBar
        sentence="Project not found."
        explanation={`The workspace has no project with the identifier ${projectId}.`}
      />
    );
  }

  const live = liveStatus(rows.map(runPresentationStatus));
  const contributed = listEntityTabs("project", { selection, snapshot });
  const completeness = projectSnapshotCompleteness(project, experiments, []);

  const docs = projectDocsOf(knowledge.notes, [
    project.path,
    ...experiments.map((experiment) => experiment.path),
    ...rows.map((run) => run.path),
  ]);
  const openDoc = (relPath: string): void =>
    setSelection({ objectType: "knowledge", objectId: relPath });
  const knowledgeLoading = knowledge.loading && knowledge.notes.length === 0;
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
    <WorkbenchOperationState
      kind="loading"
      title="Loading experiments…"
      skeletonRows={ui.skeleton.compact}
    />
  );
  const newExperiment = (): void => setNewExperimentOpen(true);

  const noAssets = (
    <div className={layoutStyles.emptyAssets}>
      <EmptyState title="No assets yet" />
      <CommandBlock command={`molab asset import TITLE PATH -p ${project.name}`} />
    </div>
  );

  const tabs = [
    {
      value: "overview",
      label: "Overview",
      content: (
        <div className={layoutStyles.column}>
          {experimentsLoading ? (
            loadingExperiments
          ) : (
            <ProjectOverview
              projectName={project.name}
              experiments={experiments}
              runs={rows}
              docs={docs}
              loading={inventory.isPending}
              writeDeniedReason={writeDeniedReason}
              onOpenRuns={openRuns}
              onResume={({ run }) =>
                void navigate(
                  runPath(run.projectId, run.experimentId, run.id, undefined, { create: "resume" }),
                )
              }
              onOpenExperiment={openExperiment}
              onNewExperiment={newExperiment}
              onChanged={onRefresh}
            />
          )}
        </div>
      ),
    },
    {
      value: "experiments",
      label: "Experiments",
      content: (
        <div className={layoutStyles.column}>
          {experimentsLoading ? (
            loadingExperiments
          ) : (
            <ProjectExperiments
              experiments={experiments}
              rows={rows}
              docs={docs}
              loading={inventory.isPending}
              writeDeniedReason={writeDeniedReason}
              onOpenExperiment={(id, view) =>
                setSelection({ objectType: "experiment", objectId: id, experimentView: view })
              }
              onNewRun={(id) => void navigate(`${experimentPath(projectId, id)}?run=new`)}
              onOpenRun={(run) => openRun(run)}
              onResumeRun={(run) =>
                void navigate(
                  runPath(run.projectId, run.experimentId, run.id, undefined, { create: "resume" }),
                )
              }
              onOpenDoc={openDoc}
            />
          )}
        </div>
      ),
    },
    {
      value: "metrics",
      label: "Metrics",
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
      value: "knowledge",
      label: "Knowledge",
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
      content: (
        <AssetsTab
          projects={assetProjects}
          experiments={experiments}
          writeDeniedReason={writeDeniedReason}
          empty={noAssets}
          onSelect={setSelection}
        />
      ),
    },
    ...contributed.map(({ id, value, label, Component }) => ({
      value,
      label,
      content: (
        <LazySurface resetKey={`${id}:${projectId}`} loadingTitle={`Loading ${label}…`}>
          <Component
            selection={selection}
            snapshot={snapshot}
            inspectorTarget={inspectorTarget}
            onInspectorTargetChange={onInspectorTargetChange}
            onRefresh={onRefresh}
          />
        </LazySurface>
      ),
    })),
  ];

  return (
    <>
      <EntityPage
        title={project.name}
        status={live && <StatusBadge status={live} />}
        primary={
          askedView === "assets" ? (
            <Button
              icon={<ArrowUploadRegular />}
              disabled={Boolean(writeDeniedReason)}
              title={writeDeniedReason ?? undefined}
              onClick={() => setImportOpen(true)}
            >
              Import
            </Button>
          ) : (
            <Button
              appearance="primary"
              icon={<AddRegular />}
              disabled={Boolean(writeDeniedReason)}
              onClick={newExperiment}
            >
              New experiment
            </Button>
          )
        }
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
                projectView: KNOWLEDGE_MAP_VIEW,
              })
            }
            onDelete={deleteProject}
          />
        }
        // A view this page does not have (an old link) opens the Overview.
        activeTab={tabs.some((tab) => tab.value === askedView) ? askedView : "overview"}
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
          void queryClient.invalidateQueries(projectAssetsQueryOptions(projectId));
          onRefresh();
        }}
      />
    </>
  );
};
