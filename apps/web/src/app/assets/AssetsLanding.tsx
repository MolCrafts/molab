/** `/assets`: the assets of every project of the workspace, and Import. */

import { Button } from "@fluentui/react-components";
import { ArrowUploadRegular } from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { usePermissions } from "@/app/auth";
import { EmptyState, EntityPage } from "@/app/components/entity";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import type { NavigationLandingProps } from "@/app/navigation/sections";
import { projectAssetsQueryOptions } from "@/app/state/entityQueries";
import { useNavigationState } from "@/app/state/useNavigationState";
import { activeWorkspaceProjects } from "@/app/state/useWorkspaceState";
import { AssetsTab } from "./AssetsTab";
import { ImportAssetDialog } from "./ImportAssetDialog";

export const AssetsLanding = ({ snapshot, onRefresh }: NavigationLandingProps): JSX.Element => {
  const [importOpen, setImportOpen] = useState(false);
  const { writeDeniedReason } = usePermissions();
  const { setSelection } = useNavigationState(snapshot);
  const queryClient = useQueryClient();
  const { rows } = useScopeRuns({}, true);
  const projects = useMemo(() => activeWorkspaceProjects(snapshot), [snapshot]);
  // The snapshot holds experiments only of opened projects; the run inventory names them all.
  const experiments = useMemo(
    () => [
      ...new Map(
        rows.map(({ projectId, experimentId, experimentName }) => [
          `${projectId}/${experimentId}`,
          { id: experimentId, name: experimentName || experimentId, projectId },
        ]),
      ).values(),
    ],
    [rows],
  );
  const denied = Boolean(writeDeniedReason) || projects.length === 0;
  const importButton = (
    <Button
      icon={<ArrowUploadRegular />}
      disabled={denied}
      title={writeDeniedReason ?? undefined}
      onClick={() => setImportOpen(true)}
    >
      Import
    </Button>
  );
  return (
    <EntityPage title="Assets" primary={importButton}>
      <AssetsTab
        projects={projects}
        experiments={experiments}
        writeDeniedReason={writeDeniedReason}
        empty={<EmptyState title="No assets yet" />}
        onSelect={setSelection}
      />
      <ImportAssetDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        projects={projects}
        onImported={() => {
          for (const { id } of projects)
            void queryClient.invalidateQueries(projectAssetsQueryOptions(id));
          onRefresh();
        }}
      />
    </EntityPage>
  );
};
