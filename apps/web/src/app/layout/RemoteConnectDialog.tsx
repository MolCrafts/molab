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
 * VS Code quick-input style: top-centered, one line of chrome, enter to submit.
 */

import { type JSX, useCallback, useEffect, useState } from "react";
import { workspacesApi } from "@/api";
import type { ServedWorkspaceSummary } from "@/app/types";

import { parseHostQualifiedLabel } from "@/lib/workspace-path";
export interface RemoteConnectDialogProps {
  workspace: ServedWorkspaceSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** User pressed Esc. Distinct from the dialog closing after a successful login. */
  onDismiss?: () => void;
  onConnected: () => void;
}

export const RemoteConnectDialog = ({
  workspace,
  open,
  onOpenChange,
  onDismiss,
  onConnected,
}: RemoteConnectDialogProps): JSX.Element => {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCode("");
      setError(null);
      setBusy(false);
    }
    // Clear the OTP field when the target workspace changes.
    void workspace?.key;
  }, [open, workspace?.key]);

  const submit = useCallback(async () => {
    if (!workspace || !code.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await workspacesApi.connectWorkspace(workspace.key, code.trim());
      onOpenChange(false);
      onConnected();
    } catch (err) {
      setError(apiErrorMessage(err, String(err)));
    } finally {
      setBusy(false);
    }
  }, [workspace, code, busy, onOpenChange, onConnected]);

  const host = workspace ? (parseHostQualifiedLabel(workspace.label)?.host ?? "remote") : "remote";

  // L13: a quick input that must be answered — no outside click; Esc dismisses.
  const dismiss = () => {
    onDismiss?.();
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (data.type === "backdropClick") return;
        if (data.type === "escapeKeyDown") {
          dismiss();
          return;
        }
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
            <DialogTitle>{`Connect to ${host}`}</DialogTitle>
            <DialogContent>
              <Field
                label={`Connect to ${host} · verification code · ↵ to connect, Esc to dismiss`}
              >
                <Input
                  appearance="underline"
                  value={code}
                  disabled={busy}
                  placeholder={"Verification code"}
                  onFocus={(event) => event.currentTarget.select()}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  onChange={(_, { value: next }) => {
                    setCode(next);
                    if (error) setError(null);
                  }}
                />
              </Field>
              {error && (
                <FailureMessage title={`Could not connect to ${host}`}>{error}</FailureMessage>
              )}
              {busy && <Spinner size="tiny" label="Working…" />}
            </DialogContent>
            <DialogActions>
              <Button type="button" onClick={() => dismiss()}>
                Cancel
              </Button>
              <Button appearance="primary" type="submit" disabled={busy}>
                Connect
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
};
