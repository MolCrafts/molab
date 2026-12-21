import { makeStyles, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * The workspace Dashboard (Figma L01): the Overview view, at `/`. New project
 * and ⋯ sit at the right of the editor tab row. The runs that need a person, the ones going and
 * the ones just finished are the side bar's lists (`DashboardExplorer`), so the
 * page itself holds instruments only. Workspace problems are one band above it.
 */

import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import { type JSX, useCallback, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { activeNeedsAuth } from "@/api/errors";
import { CreateProjectDialog } from "@/app/components/CreateProjectDialog";
import { DashboardAttention } from "@/app/dashboard/DashboardAttention";
import { DashboardEditorActions } from "@/app/dashboard/DashboardEditorActions";
import {
  buildDashboardModel,
  isInventoryBlocked,
  showDashboardSkeleton,
  showTruncationStrip,
} from "@/app/dashboard/dashboardModel";
import { useWorkspaceTabVisible } from "@/app/dashboard/useWorkspaceTab";
import { WorkspaceOverview } from "@/app/dashboard/WorkspaceOverview";
import type { NavigationLandingProps } from "@/app/navigation/sections";
import { usePreview } from "@/app/preview/PreviewContext";
import { runsHref } from "@/app/renderers/scopeStory";
import { runPresentationStatus } from "@/app/runs/projections";
import { useWorkspaceRuns } from "@/app/runs/useWorkspaceRuns";
import { isActiveStatus } from "@/app/status/vocabulary";
import { WorkbenchOperationState } from "@/components/workbench";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  content: {
    minHeight: "0",
    flex: "1",
  },
});

export const DashboardPage = ({ snapshot, onRefresh }: NavigationLandingProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { rows, loading, error, refresh, truncated, unreachable, lastSyncedAt } =
    useWorkspaceRuns();
  const navigate = useNavigate();
  const preview = usePreview();
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const openRuns = useCallback(
    (filter?: string) => {
      void navigate(runsHref(filter));
    },
    [navigate],
  );

  const waitingForCode = activeNeedsAuth(snapshot.workspaces);
  const reportRunsError = waitingForCode ? null : error;
  const blocked = isInventoryBlocked(snapshot, {
    runsError: reportRunsError,
    unreachableKeys: unreachable,
  });
  const model = useMemo(
    () =>
      buildDashboardModel(snapshot, rows, {
        runsError: reportRunsError,
        truncated,
        unreachableKeys: unreachable,
      }),
    [snapshot, rows, reportRunsError, truncated, unreachable],
  );
  const projects = useMemo(
    () => snapshot.projects.map((project) => ({ id: project.id, name: project.name })),
    [snapshot.projects],
  );
  const active = useMemo(
    () => rows.some((row) => isActiveStatus(runPresentationStatus(row))),
    [rows],
  );
  const skeleton =
    (waitingForCode && rows.length === 0) ||
    showDashboardSkeleton({
      loading,
      rowCount: rows.length,
      synced: lastSyncedAt !== null,
      blocked,
    });
  const workspaceTab = useWorkspaceTabVisible(snapshot);

  if (!workspaceTab) {
    return <Navigate to="/projects" replace />;
  }

  const partial = blocked || showTruncationStrip(truncated, error);
  const overview = skeleton ? (
    <WorkbenchOperationState
      kind="loading"
      title="Loading workspace status"
      skeletonRows={ui.skeleton.regular}
    />
  ) : blocked && rows.length === 0 ? null : (
    <WorkspaceOverview
      rows={rows}
      projects={projects}
      partial={partial}
      inventoryBlocked={blocked}
      onOpenRuns={openRuns}
      onPreviewProject={(projectId) => preview.preview({ kind: "project", projectId })}
      onNewProject={() => setNewProjectOpen(true)}
    />
  );

  return (
    <div className={layoutStyles.column}>
      <DashboardAttention items={model.operational} overflow={model.operationalOverflow} />
      <section aria-label="Dashboard" className={layoutStyles.content}>
        <WorkspaceDocumentActions>
          <DashboardEditorActions
            active={active}
            syncing={loading}
            onNewProject={() => setNewProjectOpen(true)}
            onOpenRuns={() => openRuns()}
            onOpenProjects={() => void navigate("/projects")}
            onSync={() => {
              refresh();
              onRefresh();
            }}
          />
        </WorkspaceDocumentActions>
        {overview}
      </section>
      <CreateProjectDialog
        open={newProjectOpen}
        onOpenChange={setNewProjectOpen}
        showTrigger={false}
        onProjectCreated={onRefresh}
      />
    </div>
  );
};
