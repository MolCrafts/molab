import { FailureMessage } from "@/components/FailureMessage";
/**
 * Modal dialog that registers a compute target — used from Settings and as the
 * inline "+ Add target..." shortcut inside Create Experiment / Create Run flows
 * so users don't have to leave their current task to register a new target.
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

import type { TargetCreateRequest } from "@/api/generated/models/TargetCreateRequest";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { MolqService } from "@/api/generated/services/MolqService";
import { TargetsService } from "@/api/generated/services/TargetsService";
import { isSubmitShortcut } from "@/components/dialog/dialogKeys";

interface AddTargetDialogProps {
  trigger: ReactElement;
  onCreated?: (target: TargetResponse) => void;
}

export function AddTargetDialog({ trigger, onCreated }: AddTargetDialogProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [clusterId, setClusterId] = useState("");
  const [root, setRoot] = useState("");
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
    setError(null);
  };

  const handleSubmit = async (): Promise<void> => {
    if (!destinations.data || !clusterId) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload: TargetCreateRequest = {
        name: name.trim(),
        scratchRoot: root.trim(),
        registryId: destinations.data.registryId,
        clusterId,
      };
      const created = await TargetsService.createTargetEndpoint(payload);
      changeOpen(false);
      onCreated?.(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add target");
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
            <DialogTitle>Add compute target</DialogTitle>
            <DialogContent>
              <p>
                Register a destination for runs. Local targets execute on this machine; remote
                targets dispatch via SSH and an optional batch scheduler.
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
              <Field label="Scratch root" required>
                <Input
                  appearance="underline"
                  value={root}
                  onChange={(_, data) => setRoot(data.value)}
                  placeholder="/scratch/me/molab"
                  required
                />
              </Field>

              {error && (
                <FailureMessage title="Could not add the compute target">{error}</FailureMessage>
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
                {submitting ? "Adding…" : "Add target"}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
