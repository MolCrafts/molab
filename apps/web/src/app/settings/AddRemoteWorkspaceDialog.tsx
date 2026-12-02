import { FailureMessage } from "@/components/FailureMessage";
/**
 * Modal dialog that registers a remote workspace. Mirrors AddTargetDialog
 * for consistency with the Compute targets flow.
 */

import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Field,
  Input,
  Select,
} from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { type ReactElement, useState } from "react";

import { WorkspaceTargetCreateRequest } from "@/api/generated/models/WorkspaceTargetCreateRequest";
import type { WorkspaceTargetResponse } from "@/api/generated/models/WorkspaceTargetResponse";
import { MolqService } from "@/api/generated/services/MolqService";
import { WorkspaceService } from "@/api/generated/services/WorkspaceService";
import { isSubmitShortcut } from "@/components/dialog/dialogKeys";

interface AddRemoteWorkspaceDialogProps {
  trigger: ReactElement;
  onCreated?: (target: WorkspaceTargetResponse) => void;
}

export function AddRemoteWorkspaceDialog({
  trigger,
  onCreated,
}: AddRemoteWorkspaceDialogProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [clusterId, setClusterId] = useState("");
  const [root, setRoot] = useState("");
  const [cacheMode, setCacheMode] = useState(WorkspaceTargetCreateRequest.cacheMode.PINNED);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const destinations = useQuery({
    queryKey: ["molq", "destinations"],
    queryFn: () => MolqService.listDestinations(),
    enabled: open,
  });

  // The fields start empty each time, as they did when the form unmounted on close.
  const changeOpen = (next: boolean): void => {
    setOpen(next);
    if (next) return;
    setName("");
    setClusterId("");
    setRoot("");
    setCacheMode(WorkspaceTargetCreateRequest.cacheMode.PINNED);
    setError(null);
  };

  const handleSubmit = async (): Promise<void> => {
    if (!destinations.data || !clusterId) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload: WorkspaceTargetCreateRequest = {
        name: name.trim(),
        rootPath: root.trim(),
        registryId: destinations.data.registryId,
        clusterId,
        cacheMode,
      };
      const created = await WorkspaceService.createWorkspaceTarget(payload);
      changeOpen(false);
      onCreated?.(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add remote workspace");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!submitting) changeOpen(data.open);
      }}
    >
      <DialogTrigger disableButtonEnhancement>{trigger}</DialogTrigger>
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!submitting) void handleSubmit();
          }}
          onKeyDown={(event) => {
            if (isSubmitShortcut(event.nativeEvent)) {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.requestSubmit();
            }
          }}
        >
          <DialogBody>
            <DialogTitle>Add remote workspace</DialogTitle>
            <DialogContent>
              <p>
                Register a remote workspace root reachable over SSH. The remote directory must
                already exist — this descriptor only tells molab how to reach it.
              </p>
              <Field label="Name" required>
                <Input
                  appearance="underline"
                  value={name}
                  onChange={(_, data) => setName(data.value)}
                  required
                />
              </Field>
              <Field
                label="Destination"
                required
                hint={
                  destinations.isPending
                    ? "Loading destinations…"
                    : destinations.data?.destinations.length === 0
                      ? "Register a destination in molq first."
                      : undefined
                }
                validationMessage={
                  destinations.isError ? "Unable to load destinations." : undefined
                }
              >
                <Select
                  appearance="underline"
                  value={clusterId}
                  onChange={(_, data) => setClusterId(data.value)}
                  required
                >
                  <option value="">Choose a destination</option>
                  {destinations.data?.destinations.map((destination) => (
                    <option key={destination.id} value={destination.id}>
                      {destination.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Workspace root" required>
                <Input
                  appearance="underline"
                  value={root}
                  onChange={(_, data) => setRoot(data.value)}
                  placeholder="/scratch/me/molab"
                  required
                />
              </Field>
              <Field label="Content cache">
                <Select
                  appearance="underline"
                  value={cacheMode}
                  onChange={(_, data) =>
                    setCacheMode(data.value as WorkspaceTargetCreateRequest.cacheMode)
                  }
                >
                  <option value="pinned">Keep until refresh</option>
                  <option value="strict">Fetch on every read</option>
                </Select>
              </Field>
              {error && (
                <FailureMessage title="Could not add the remote workspace">{error}</FailureMessage>
              )}
            </DialogContent>
            <DialogActions>
              <Button disabled={submitting} onClick={() => changeOpen(false)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                type="submit"
                disabled={
                  submitting || !clusterId || !destinations.data || !name.trim() || !root.trim()
                }
              >
                {submitting ? "Adding…" : "Add workspace"}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
