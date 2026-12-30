import { NavigationExplorerHost } from "@/app/navigation/NavigationExplorerHost";
import { getNavigationContribution } from "@/app/navigation/sections";
import type { LeftPanelView, Selection, WorkspaceSnapshot } from "@/app/types";
import { useWorkbenchGeneration } from "@/plugins/contributions/workbench";
import { useLayoutStyles } from "./leftPanelStyles";

interface LeftPanelProps {
  view: LeftPanelView;
  selection: Selection | null;
  snapshot: WorkspaceSnapshot;
  searchQuery?: string;
  onSelect: (selection: Selection) => void;
  onOpenWorkspace: (path: string, options?: { createIfMissing?: boolean }) => Promise<void>;
  onCreateDirectory: (path: string) => void;
  onCreateFile: (path: string) => void;
  onRefresh: () => void;
  onExpandDirectory?: (dirPath: string, options?: { retry?: boolean }) => void;
  onExpandProject?: (projectId: string) => void;
  onExpandExperiment?: (projectId: string, experimentId: string) => void;
  isProjectExpanded?: (projectId: string) => boolean;
  isExperimentExpanded?: (projectId: string, experimentId: string) => boolean;
  dataEpoch?: number;
}

/**
 * The side bar (L00): the active section's explorer. The activity bar is the
 * shell's, outside this column. Each feature owns its explorer, queries, and
 * dialogs.
 */
export const LeftPanel = (props: LeftPanelProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { view, snapshot, dataEpoch = 0 } = props;
  useWorkbenchGeneration();
  const contribution = getNavigationContribution(view);
  const explorerHost = (
    <NavigationExplorerHost
      contribution={contribution}
      explorerProps={{
        snapshot,
        selection: props.selection,
        searchQuery: props.searchQuery ?? "",
        onSelect: props.onSelect,
        onRefresh: props.onRefresh,
        fileSystem: {
          onOpenWorkspace: props.onOpenWorkspace,
          onCreateDirectory: props.onCreateDirectory,
          onCreateFile: props.onCreateFile,
          onExpandDirectory: props.onExpandDirectory,
          dataEpoch,
        },
        projectTree: {
          onExpandProject: props.onExpandProject,
          onExpandExperiment: props.onExpandExperiment,
          isProjectExpanded: props.isProjectExpanded,
          isExperimentExpanded: props.isExperimentExpanded,
          dataEpoch,
        },
      }}
    />
  );

  return (
    <aside aria-label="Side bar" className={layoutStyles.sideBar} data-shell-region="sidebar">
      {explorerHost}
    </aside>
  );
};
