import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Tooltip,
} from "@fluentui/react-components";
import { QuestionCircleRegular } from "@fluentui/react-icons";
import type { ReactNode } from "react";
import { useWorkspaceTabVisible } from "@/app/dashboard/useWorkspaceTab";
import type { LeftPanelView, WorkspaceSnapshot } from "@/app/types";
import { LeftIconRail } from "@/components/layout/ExplorerShell";
import { ui } from "@/lib/ui-tokens";
import { useWorkbenchGeneration } from "@/plugins/contributions/workbench";
import { prefetchNavigationView } from "./prefetch";
import { managementNavigationContribution, railNavigationContributions } from "./sections";

export interface NavigationRailProps {
  activeId: LeftPanelView;
  /** Served directory kind. Levels above it drop off the rail. */
  scopeKind?: string | null;
  snapshot: WorkspaceSnapshot;
  onSelect: (id: LeftPanelView) => void;
  /** Above Settings at the foot of the bar: the account menu. */
  account?: ReactNode;
}

/** Why the Dashboard is on the rail but cannot be opened. */
export const DASHBOARD_UNAVAILABLE = "not available in this version";

const DOCS_URL = "https://github.com/MolCrafts/molab/tree/master/docs/en";
const ISSUES_URL = "https://github.com/MolCrafts/molab/issues";

const useStyles = makeStyles({ help: { display: "grid", justifyItems: "center" } });

/** Help at the foot of the rail: the documentation and where to report a problem. */
const HelpMenu = (): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.help}>
      <Menu positioning="after-bottom">
        <Tooltip content="Help" relationship="label" positioning="after">
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              aria-label="Help"
              icon={<QuestionCircleRegular width={ui.icon.large} height={ui.icon.large} />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={() => window.open(DOCS_URL, "_blank", "noopener")}>
              Documentation
            </MenuItem>
            <MenuItem onClick={() => window.open(ISSUES_URL, "_blank", "noopener")}>
              Report a problem
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </div>
  );
};

/**
 * The activity bar: product section metadata on the shared icon rail. The
 * Dashboard stays on the rail but is not open during the redesign (38 % ink,
 * frames 211:6742 ff.); Help closes the foot of the rail.
 */
export const NavigationRail = ({
  activeId,
  scopeKind,
  snapshot,
  onSelect,
  account,
}: NavigationRailProps): JSX.Element => {
  useWorkbenchGeneration();
  const workspaceTab = useWorkspaceTabVisible(snapshot);
  const items = railNavigationContributions(scopeKind).filter(
    (item) => item.id !== "dashboard" || workspaceTab,
  );
  const footer = managementNavigationContribution() ?? null;
  return (
    <LeftIconRail
      items={items.map((contribution, index, all) => ({
        ...contribution,
        separatorBefore:
          contribution.placement === "secondary" && all[index - 1]?.placement !== "secondary",
        onIntent: () => prefetchNavigationView(contribution.id),
        disabledReason: contribution.id === "dashboard" ? DASHBOARD_UNAVAILABLE : undefined,
      }))}
      activeId={activeId}
      onSelect={(id) => {
        if (id !== "dashboard") onSelect(id as LeftPanelView);
      }}
      footer={footer ? { ...footer, onIntent: () => prefetchNavigationView(footer.id) } : null}
      footerSlot={account}
      tailSlot={<HelpMenu />}
    />
  );
};
