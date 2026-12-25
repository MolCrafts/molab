import { ErrorBar } from "@molcrafts/ui/react-error";
import { type ReactNode, Suspense } from "react";
import { SurfaceErrorBoundary } from "@/app/layout/SurfaceErrorBoundary";
import type { TreeNodeAction } from "@/app/panels/TreeView";
import { LeftExplorer } from "@/components/layout/ExplorerShell";
import { WorkbenchOperationState } from "@/components/workbench";
import { ui } from "@/lib/ui-tokens";
import type { NavigationContribution, NavigationExplorerProps } from "./sections";

export interface NavigationExplorerHostProps {
  contribution: NavigationContribution;
  explorerProps: NavigationExplorerProps;
  actions?: ReactNode;
  blankMenu?: TreeNodeAction[];
  children?: ReactNode;
}

/** Product contribution host; shared ExplorerShell remains domain-free chrome. */
export const NavigationExplorerHost = ({
  contribution,
  explorerProps,
  actions,
  blankMenu,
  children,
}: NavigationExplorerHostProps): JSX.Element | null => {
  if (contribution.shellMode !== "explorer") return null;
  const FeatureExplorer = contribution.explorer;

  if (FeatureExplorer) {
    return (
      <SurfaceErrorBoundary
        resetKey={`explorer:${contribution.id}`}
        fallback={(error) => (
          <LeftExplorer title={contribution.explorerTitle}>
            <ErrorBar
              sentence={`Could not load ${contribution.explorerTitle.toLowerCase()}.`}
              detail={error.message}
            />
          </LeftExplorer>
        )}
      >
        <Suspense
          fallback={
            <LeftExplorer title={contribution.explorerTitle}>
              <WorkbenchOperationState
                kind="loading"
                density="compact"
                title={`Loading ${contribution.explorerTitle.toLowerCase()}…`}
                skeletonRows={ui.skeleton.compact}
              />
            </LeftExplorer>
          }
        >
          <FeatureExplorer {...explorerProps} />
        </Suspense>
      </SurfaceErrorBoundary>
    );
  }

  return (
    <LeftExplorer title={contribution.explorerTitle} actions={actions} blankMenu={blankMenu}>
      {children ?? (
        <WorkbenchOperationState
          kind="disabled"
          density="compact"
          title="Explorer unavailable"
          detail="This section has no explorer contribution."
        />
      )}
    </LeftExplorer>
  );
};
