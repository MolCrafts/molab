/** The Dashboard's ⋯ menu in the editor tab row: Open runs, Open projects and Sync now. */
import {
  Button,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Tooltip,
} from "@fluentui/react-components";
import { MoreHorizontalRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  menuPopover: {
    width: ui.column.wide,
  },
});

export interface DashboardEditorActionsProps {
  syncing: boolean;
  onOpenRuns: () => void;
  onOpenProjects: () => void;
  onSync: () => void;
}

export function DashboardEditorActions({
  syncing,
  onOpenRuns,
  onOpenProjects,
  onSync,
}: DashboardEditorActionsProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  return (
    <Menu>
      <Tooltip content="More actions" relationship="label">
        <MenuTrigger disableButtonEnhancement>
          <Button
            appearance="subtle"
            size="small"
            aria-label="More actions"
            icon={<MoreHorizontalRegular className={layoutStyles.icon} />}
          />
        </MenuTrigger>
      </Tooltip>
      <MenuPopover className={layoutStyles.menuPopover}>
        <MenuList>
          <MenuItem onClick={onOpenRuns}>Open runs</MenuItem>
          <MenuItem onClick={onOpenProjects}>Open projects</MenuItem>
          <MenuDivider />
          <MenuItem disabled={syncing} onClick={onSync}>
            {syncing ? "Syncing…" : "Sync now"}
          </MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
