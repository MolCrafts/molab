/**
 * The Dashboard's editor actions (Figma L01-1, decision 5): New project —
 * secondary while runs are going — then ⋯ with New project…, Open runs, Open
 * projects and Sync now.
 */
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
  tokens,
} from "@fluentui/react-components";
import { AddRegular, MoreHorizontalRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { usePermissions } from "@/app/auth";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  menuPopover: {
    width: ui.column.wide,
  },
});

export interface DashboardEditorActionsProps {
  /** Runs are going: New project steps back to secondary. */
  active: boolean;
  syncing: boolean;
  onNewProject: () => void;
  onOpenRuns: () => void;
  onOpenProjects: () => void;
  onSync: () => void;
}

export function DashboardEditorActions({
  active,
  syncing,
  onNewProject,
  onOpenRuns,
  onOpenProjects,
  onSync,
}: DashboardEditorActionsProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const { writeDeniedReason } = usePermissions();
  const canWrite = !writeDeniedReason;
  return (
    <div className={layoutStyles.row}>
      <Tooltip content="New project" relationship="label">
        <Button
          icon={<AddRegular />}
          disabled={!canWrite}
          onClick={onNewProject}
          appearance={active ? "secondary" : "primary"}
          size="small"
        />
      </Tooltip>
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
            <MenuItem disabled={!canWrite} onClick={onNewProject}>
              New project…
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={onOpenRuns}>Open runs</MenuItem>
            <MenuItem onClick={onOpenProjects}>Open projects</MenuItem>
            <MenuDivider />
            <MenuItem disabled={syncing} onClick={onSync}>
              {syncing ? "Syncing…" : "Sync now"}
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </div>
  );
}
