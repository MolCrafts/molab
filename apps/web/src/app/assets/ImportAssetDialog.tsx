/**
 * Import a file already in the served workspace as a project asset (L08) —
 * the same verb as `molab asset import` (`POST /projects/{id}/assets`).
 */
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Label,
  makeStyles,
  Select,
  tokens,
} from "@fluentui/react-components";
import { useQueryClient } from "@tanstack/react-query";
import { type JSX, useEffect, useState } from "react";
import { assetsApi } from "@/api";
import { projectKeys } from "@/app/state/entityQueries";
import type { ProjectSummary } from "@/app/types";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { FailureMessage } from "@/components/FailureMessage";

import { toast } from "@/components/ui/toast";

const useLayoutStyles = makeStyles({
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalM,
  },
  importAssetDialogGrid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
  input: {
    fontFamily: tokens.fontFamilyMonospace,
  },
});

interface ImportAssetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: readonly ProjectSummary[];
  /** The project to preselect. */
  projectId?: string;
  onImported: () => void;
}

/** A workspace-relative path: no leading slash, no `..`. */
export const importPathProblem = (path: string): string | null => {
  const trimmed = path.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return "Use a path inside the workspace, without a leading /.";
  if (trimmed.split("/").includes("..")) return "The path cannot leave the workspace (..).";
  return null;
};

const baseName = (path: string): string => path.trim().split("/").filter(Boolean).at(-1) ?? "";

export const ImportAssetDialog = ({
  open,
  onOpenChange,
  projects,
  projectId: initialProjectId,
  onImported,
}: ImportAssetDialogProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const queryClient = useQueryClient();
  const [projectId, setProjectId] = useState(initialProjectId ?? projects[0]?.id ?? "");
  const [path, setPath] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setProjectId(initialProjectId ?? projects[0]?.id ?? "");
      setPath("");
      setTitle("");
      setError(null);
    }
  }, [open, initialProjectId, projects]);

  const problem = importPathProblem(path);
  const name = title.trim() || baseName(path);

  const submit = async (): Promise<void> => {
    if (problem || !projectId || !path.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await assetsApi.importFile(projectId, name, path.trim());
      await queryClient.invalidateQueries({ queryKey: projectKeys.assets(projectId) });
      toast(`Imported ${name}`);
      onOpenChange(false);
      onImported();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import the file");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!busy) onOpenChange(data.open);
      }}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!(!projectId || !path.trim() || Boolean(problem) || busy)) void submit();
          }}
          onKeyDown={(event) => handleDialogFormKey(event)}
        >
          <DialogBody>
            <DialogTitle>Import asset</DialogTitle>
            <DialogContent>
              <div className={layoutStyles.grid}>
                <div className={layoutStyles.importAssetDialogGrid}>
                  <Label htmlFor="import-project">Project</Label>
                  <Select
                    appearance="underline"
                    value={projectId}
                    id="import-project"
                    onChange={(_, data) => setProjectId(data.value)}
                  >
                    {projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Field label="File in the workspace" validationMessage={problem ?? undefined}>
                  <Input
                    appearance="underline"
                    value={path}
                    placeholder="data/ligands.csv"
                    className={layoutStyles.input}
                    onChange={(event) => setPath(event.target.value)}
                  />
                </Field>
                <div className={layoutStyles.importAssetDialogGrid}>
                  <Label htmlFor="import-title">Title</Label>
                  <Input
                    appearance="underline"
                    id="import-title"
                    value={title}
                    placeholder={baseName(path) || "The file name"}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </div>
              </div>
              {error && <FailureMessage title="Could not import the asset">{error}</FailureMessage>}
            </DialogContent>
            <DialogActions>
              <Button type="button" disabled={busy} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                type="submit"
                disabled={!projectId || !path.trim() || Boolean(problem) || busy}
              >
                {busy ? "Importing…" : "Import asset"}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
};
