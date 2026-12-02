import { makeStyles, tokens } from "@fluentui/react-components";
import { Suspense } from "react";
import { LazySurface } from "@/app/layout/LazySurface";
import { SurfaceErrorBoundary } from "@/app/layout/SurfaceErrorBoundary";
import { getNavigationContribution } from "@/app/navigation/sections";
import { listEntityTabs, resolveRenderersForSelection } from "@/app/registry";
import { Watermark } from "@/app/shell/Watermark";
import type { InspectorTarget, LeftPanelView, Selection, WorkspaceSnapshot } from "@/app/types";
import { FailureMessage } from "@/components/FailureMessage";
import { WorkbenchOperationState } from "@/components/workbench";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { usePluginPreferencesGeneration } from "@/plugins/preferences";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: tokens.spacingHorizontalXXL,
  },
  column: {
    display: "flex",
    height: "100%",
    flexDirection: "column",
  },
});

interface CenterPanelProps {
  selection: Selection | null;
  snapshot: WorkspaceSnapshot;
  leftPanelView?: LeftPanelView;
  inspectorTarget: InspectorTarget;

  onInspectorTargetChange: (target: InspectorTarget) => void;
  onRefresh: () => void;
}

export const CenterPanel = ({
  selection,
  snapshot,
  leftPanelView,
  inspectorTarget,
  onInspectorTargetChange,
  onRefresh,
}: CenterPanelProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // Plugin enable flags gate contributions — re-resolve when toggled.
  usePluginPreferencesGeneration();
  // Optional built-ins register after first render without requiring navigation.
  useContributionGeneration();

  if (!selection) {
    const navigation = leftPanelView ? getNavigationContribution(leftPanelView) : undefined;
    const Landing = navigation?.landing;
    if (Landing) {
      return (
        <SurfaceErrorBoundary
          resetKey={`landing:${navigation.id}`}
          fallback={(error) => (
            <div className={layoutStyles.row}>
              <FailureMessage title="Could not load this view">{error.message}</FailureMessage>
            </div>
          )}
        >
          <Suspense
            fallback={
              <div className={layoutStyles.row}>
                <WorkbenchOperationState kind="loading" title="Loading view" />
              </div>
            }
          >
            <Landing snapshot={snapshot} onRefresh={onRefresh} />
          </Suspense>
        </SurfaceErrorBoundary>
      );
    }
    // Nothing open (L00): the editor watermark, not a per-section placeholder.
    return <Watermark />;
  }

  const renderers =
    selection.objectType === "project" && selection.pluginView
      ? listEntityTabs("project", { selection, snapshot })
          .filter((view) => view.value === selection.pluginView)
          .map((view) => ({ id: view.id, title: view.label, Component: view.Component }))
      : resolveRenderersForSelection(selection, snapshot, "center");

  if (renderers.length === 0) {
    return (
      <div className={layoutStyles.row}>
        <WorkbenchOperationState kind="empty" title="Viewer unavailable" />
      </div>
    );
  }

  return (
    <div className={layoutStyles.column}>
      {renderers.map((renderer) => (
        <LazySurface
          key={`${renderer.id}:${selection.objectId}`}
          resetKey={`renderer:${renderer.id}:${selection.objectId}`}
          loadingTitle={`Loading ${renderer.title}…`}
          errorTitle={`Could not load ${renderer.title}`}
        >
          <renderer.Component
            selection={selection}
            snapshot={snapshot}
            inspectorTarget={inspectorTarget}
            onInspectorTargetChange={onInspectorTargetChange}
            onRefresh={onRefresh}
          />
        </LazySurface>
      ))}
    </div>
  );
};
