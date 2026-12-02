import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  Label,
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
import { type JSX, useState } from "react";
import { usePermissions } from "@/app/auth";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { FailureMessage } from "@/components/FailureMessage";

import { toast } from "@/components/ui/toast";

const useLayoutStyles = makeStyles({
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
  menuPopover: {
    width: "208px",
  },
  menuItem: {
    color: tokens.colorStatusDangerForeground1,
    "&:focus": {
      color: tokens.colorStatusDangerForeground1,
    },
  },
});

export interface ProjectEditorActionsProps {
  projectId: string;
  projectName: string;
  experimentCount: number;
  runCount: number;
  newExperiment: React.ReactNode;
  onOpenRuns: () => void;
  onCompareAll: (() => void) | null;
  onDelete: () => Promise<void>;
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

const DeleteProjectDialog = ({
  open,
  onOpenChange,
  projectName,
  experimentCount,
  runCount,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectName: string;
  experimentCount: number;
  runCount: number;
  onDelete: () => Promise<void>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = (next: boolean): void => {
    if (!next) {
      setTyped("");
      setError(null);
    }
    onOpenChange(next);
  };
  const confirmDeletion = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
      close(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not delete the project");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      modalType="alert"
      onOpenChange={(_, data) => {
        if (!busy) close(data.open);
      }}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!(typed.trim() !== projectName || busy)) void confirmDeletion();
          }}
          onKeyDown={(event) => handleDialogFormKey(event)}
        >
          <DialogBody>
            <DialogTitle>Delete project</DialogTitle>
            <DialogContent>
              <p>
                {
                  <>
                    Deletes <b>{projectName}</b>, its {plural(experimentCount, "experiment")} and{" "}
                    {plural(runCount, "run")}, and their files. The workspace history (git) keeps
                    the record.
                  </>
                }
              </p>
              <div className={layoutStyles.grid}>
                <Label htmlFor="delete-project-name">Type the project name to confirm</Label>
                <Input
                  appearance="underline"
                  id="delete-project-name"
                  autoComplete="off"
                  value={typed}
                  placeholder={projectName}
                  onChange={(event) => setTyped(event.target.value)}
                />
              </div>
              {error && (
                <FailureMessage title="Could not update the project">{error}</FailureMessage>
              )}
            </DialogContent>
            <DialogActions>
              <Button type="button" disabled={busy} onClick={() => close(false)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                type="submit"
                disabled={typed.trim() !== projectName || busy}
              >
                {busy ? "Deleting…" : "Delete project"}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
};

export function ProjectEditorActions({
  projectId,
  projectName,
  experimentCount,
  runCount,
  newExperiment,
  onOpenRuns,
  onCompareAll,
  onDelete,
}: ProjectEditorActionsProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const { writeDeniedReason } = usePermissions();
  const canWrite = !writeDeniedReason;
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <div className={layoutStyles.row}>
      {newExperiment}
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
            {onCompareAll ? (
              <MenuItem disabled={runCount === 0} onClick={onCompareAll}>
                Compare all runs
              </MenuItem>
            ) : null}
            <MenuDivider />
            <MenuItem
              onClick={() => {
                void navigator.clipboard.writeText(projectId);
                toast("Copied project id");
              }}
            >
              Copy project id
            </MenuItem>
            <MenuDivider />
            <MenuItem
              disabled={!canWrite}
              className={layoutStyles.menuItem}
              onClick={() => setDeleteOpen(true)}
            >
              Delete project…
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      <DeleteProjectDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        projectName={projectName}
        experimentCount={experimentCount}
        runCount={runCount}
        onDelete={onDelete}
      />
    </div>
  );
}
