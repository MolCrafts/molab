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
  Spinner,
} from "@fluentui/react-components";
import { apiErrorMessage } from "@/api/errors";
import { FailureMessage } from "@/components/FailureMessage";

/**
 * VS Code "Add Folder to Workspace" quick-input.
 * Accepts a local absolute path, remote `cluster:/abs`, or `@registry-name`.
 */

import { type JSX, useCallback, useEffect, useState } from "react";
import { workspacesApi } from "@/api";
import { requestRemoteAuth } from "@/app/layout/remoteAuthPrompt";
import type { ServedWorkspaceSummary } from "@/app/types";

export interface AddWorkspaceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
}

/** Heuristic: remote if cluster:/path, cluster:/path, or @registry-name. */
const detectKind = (raw: string): "local" | "remote" => {
  const s = raw.trim();
  if (s.startsWith("@")) return "remote";
  // SCP-style cluster:path (not Windows drive like C:\ or C:/ alone without host)
  if (/^[A-Za-z0-9._-]+@[^:]+:\//.test(s)) return "remote";
  if (/^[A-Za-z0-9._-]+:\//.test(s) && !/^[A-Za-z]:[/\\]/.test(s)) return "remote";
  return "local";
};

export const AddWorkspaceDialog = ({
  open,
  onOpenChange,
  onAdded,
}: AddWorkspaceDialogProps): JSX.Element => {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValue("");
      setError(null);
      setBusy(false);
    }
  }, [open]);

  const submit = useCallback(async () => {
    const raw = value.trim();
    if (!raw || busy) return;
    setBusy(true);
    setError(null);
    try {
      const kind = detectKind(raw);
      let added: ServedWorkspaceSummary;
      if (kind === "remote") {
        if (raw.startsWith("@")) {
          added = await workspacesApi.addWorkspace({
            kind: "remote",
            name: raw.slice(1),
            activate: true,
          });
        } else {
          added = await workspacesApi.addWorkspace({
            kind: "remote",
            path: raw,
            activate: true,
          });
        }
      } else {
        try {
          added = await workspacesApi.addWorkspace({
            kind: "local",
            path: raw,
            createIfMissing: false,
            activate: true,
          });
        } catch (first) {
          const msg = first instanceof Error ? first.message : String(first);
          if (msg.toLowerCase().includes("not found")) {
            // Offer create on second submit only when path missing — mirror Open Workspace.
            added = await workspacesApi.addWorkspace({
              kind: "local",
              path: raw,
              createIfMissing: true,
              activate: true,
            });
          } else {
            throw first;
          }
        }
      }
      onOpenChange(false);
      if (added.isRemote && (added.needsAuth || added.unreachable)) {
        requestRemoteAuth(added, "gesture");
      }
      onAdded();
    } catch (err) {
      setError(apiErrorMessage(err, String(err)));
    } finally {
      setBusy(false);
    }
  }, [value, busy, onOpenChange, onAdded]);

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        onOpenChange(data.open);
      }}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) void submit();
          }}
        >
          <DialogBody>
            <DialogTitle>Add folder to workspace</DialogTitle>
            <DialogContent>
              <Field
                label={
                  "Add folder to workspace · a local path, cluster:/abs/path, or @name · ↵ to add, Esc to cancel"
                }
              >
                <Input
                  appearance="underline"
                  value={value}
                  disabled={busy}
                  placeholder={"/path/to/workspace  or  cluster:/abs/path"}
                  onFocus={(event) => event.currentTarget.select()}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(_, { value: next }) => {
                    setValue(next);
                    if (error) setError(null);
                  }}
                />
              </Field>
              {error && <FailureMessage title="Could not add the folder">{error}</FailureMessage>}
              {busy && <Spinner size="tiny" label="Working…" />}
            </DialogContent>
            <DialogActions>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button appearance="primary" type="submit" disabled={busy}>
                Add folder
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
};
