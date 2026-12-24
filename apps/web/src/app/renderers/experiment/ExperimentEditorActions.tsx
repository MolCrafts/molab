/**
 * An experiment's editor actions: ⋯ at the right of the editor tab row, with
 * New run…, Sweep…, Copy experiment id and Delete…. The page has no primary
 * action: Resume lives on the run page, Compare in the Runs selection bar.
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
import { MoreHorizontalRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { usePermissions } from "@/app/auth";
import type { ExperimentSummary } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  icon: { width: ui.glyph.regular, height: ui.glyph.regular },
  menuPopover: { width: ui.column.wide },
  danger: {
    color: tokens.colorStatusDangerForeground1,
    "&:focus": { color: tokens.colorStatusDangerForeground1 },
  },
});

export interface ExperimentEditorActionsProps {
  experiment: ExperimentSummary;
  onNewRun: () => void;
  onSweep: () => void;
  onDelete: () => void;
}

export function ExperimentEditorActions({
  experiment,
  onNewRun,
  onSweep,
  onDelete,
}: ExperimentEditorActionsProps): JSX.Element {
  const layoutStyles = useLayoutStyles();
  const { writeDeniedReason } = usePermissions();
  const canWrite = !writeDeniedReason;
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
          <MenuItem disabled={!canWrite} onClick={onNewRun}>
            New run…
          </MenuItem>
          <MenuItem disabled={!canWrite} onClick={onSweep}>
            Sweep…
          </MenuItem>
          <MenuDivider />
          <MenuItem
            onClick={() => {
              void navigator.clipboard.writeText(experiment.id);
              toast("Copied experiment id");
            }}
          >
            Copy experiment id
          </MenuItem>
          <MenuDivider />
          <MenuItem disabled={!canWrite} className={layoutStyles.danger} onClick={onDelete}>
            Delete…
          </MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
