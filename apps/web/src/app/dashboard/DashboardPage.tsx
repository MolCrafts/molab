/**
 * The workspace Dashboard, at `/`: the workspace Overview under its title row,
 * with workspace problems above it.
 */

import { Button } from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { activeNeedsAuth } from "@/api/errors";
import { usePermissions } from "@/app/auth";
import { CreateProjectDialog } from "@/app/components/CreateProjectDialog";
import { EntityPage } from "@/app/components/entity";
import { DashboardAttention } from "@/app/dashboard/DashboardAttention";
import { DashboardEditorActions } from "@/app/dashboard/DashboardEditorActions";
import {
  isInventoryBlocked,
  showDashboardSkeleton,
  workspaceProblems,
} from "@/app/dashboard/dashboardModel";
import { useWorkspaceTabVisible } from "@/app/dashboard/useWorkspaceTab";
import { WorkspaceOverview } from "@/app/dashboard/WorkspaceOverview";
import { runsPath } from "@/app/entities/paths";
import type { NavigationLandingProps } from "@/app/navigation/sections";
import { runPresentationStatus } from "@/app/runs/projections";
import { useWorkspaceRuns } from "@/app/runs/useWorkspaceRuns";
import { liveStatus } from "@/app/status/vocabulary";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

export const DashboardPage = ({ snapshot, onRefresh }: NavigationLandingProps): JSX.Element => {
  const { rows, loading, error, refresh, truncated, unreachable, lastSyncedAt } =
    useWorkspaceRuns();
  const navigate = useNavigate();
  const { writeDeniedReason } = usePermissions();
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const workspaceTab = useWorkspaceTabVisible(snapshot);

  const waitingForCode = activeNeedsAuth(snapshot.workspaces);
  const inventory = useMemo(
    () => ({ runsError: waitingForCode ? null : error, truncated, unreachableKeys: unreachable }),
    [waitingForCode, error, truncated, unreachable],
  );
  const problems = useMemo(() => workspaceProblems(snapshot, inventory), [snapshot, inventory]);
  const live = useMemo(() => liveStatus(rows.map(runPresentationStatus)), [rows]);

  if (!workspaceTab) return <Navigate to="/projects" replace />;

  const blocked = isInventoryBlocked(snapshot, inventory);
  const skeleton =
    (waitingForCode && rows.length === 0) ||
    showDashboardSkeleton({
      loading,
      rowCount: rows.length,
      synced: lastSyncedAt !== null,
      blocked,
    });
  const reload = (): void => {
    refresh();
    onRefresh();
  };
  const newProject = (): void => setNewProjectOpen(true);

  return (
    <EntityPage
      title="Dashboard"
      status={live && <StatusBadge status={live} />}
      primary={
        <Button
          appearance="primary"
          icon={<AddRegular />}
          disabled={Boolean(writeDeniedReason)}
          title={writeDeniedReason ?? undefined}
          onClick={newProject}
        >
          New project
        </Button>
      }
      actions={
        <DashboardEditorActions
          syncing={loading}
          onOpenRuns={() => void navigate("/runs")}
          onOpenProjects={() => void navigate("/projects")}
          onSync={reload}
        />
      }
    >
      <DashboardAttention {...problems} />
      {skeleton ? (
        <WorkbenchOperationState
          kind="loading"
          title="Loading workspace status"
          skeletonRows={ui.skeleton.regular}
        />
      ) : blocked && rows.length === 0 ? null : (
        <WorkspaceOverview
          rows={rows}
          projects={snapshot.projects}
          writeDeniedReason={writeDeniedReason}
          onOpenRuns={(facet, value) => void navigate(runsPath({ [facet]: value }))}
          onNewProject={newProject}
          onChanged={reload}
        />
      )}
      <CreateProjectDialog
        open={newProjectOpen}
        onOpenChange={setNewProjectOpen}
        showTrigger={false}
        onProjectCreated={onRefresh}
      />
    </EntityPage>
  );
};
