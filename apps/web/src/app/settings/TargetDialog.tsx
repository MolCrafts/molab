/**
 * Registers a compute target, or changes one: where its jobs go, and what each
 * asks for unless its submission says otherwise. Used from Settings and as the
 * "Add new target" shortcut of the New experiment and New run dialogs.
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
  makeStyles,
  Select,
  Textarea,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type JSX, type ReactElement, useState } from "react";
import { apiErrorMessage } from "@/api/errors";
import type { TargetCreateRequest } from "@/api/generated/models/TargetCreateRequest";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { TargetsService } from "@/api/generated/services/TargetsService";
import { JobFields } from "@/app/runs/JobFields";
import { resourceOptions } from "@/app/runs/jobOptions";
import {
  destinationsQueryOptions,
  targetsQueryOptions,
  useTakesResources,
} from "@/app/state/targets";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";

const useStyles = makeStyles({
  fields: { display: "grid", rowGap: tokens.spacingVerticalM },
});

interface TargetDialogProps {
  trigger: ReactElement;
  /** The target to change; absent, a new one is added. */
  target?: TargetResponse;
  onSaved?: (target: TargetResponse) => void;
}

const TargetForm = ({
  target,
  onClose,
  onSaved,
}: Omit<TargetDialogProps, "trigger"> & { onClose: () => void }): JSX.Element => {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [name, setName] = useState(target?.name ?? "");
  const [clusterId, setClusterId] = useState(target?.clusterId ?? "");
  const [root, setRoot] = useState(target?.scratchRoot ?? "");
  const [resources, setResources] = useState(() => resourceOptions(target?.job ?? {}));
  const [python, setPython] = useState(target?.job?.python ?? "");
  const [setup, setSetup] = useState((target?.job?.preamble ?? []).join("\n"));
  const destinations = useQuery(destinationsQueryOptions());
  const takesResources = useTakesResources(clusterId);
  const save = useMutation({
    mutationFn: (payload: TargetCreateRequest) =>
      target
        ? TargetsService.updateTargetEndpoint(target.name, payload)
        : TargetsService.createTargetEndpoint(payload),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: targetsQueryOptions().queryKey });
      onClose();
      onSaved?.(saved);
    },
  });
  const known = destinations.data;
  const complete = Boolean(known && clusterId && name.trim() && root.trim());
  const submit = (): void => {
    if (!known || !complete || save.isPending) return;
    save.mutate({
      name: name.trim(),
      scratchRoot: root.trim(),
      registryId: known.registryId,
      clusterId,
      job: {
        ...(takesResources ? resourceOptions(resources) : {}),
        python: python.trim() || null,
        preamble: setup.split("\n").filter((line) => line.trim()),
      },
    });
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        submit();
      }}
      onKeyDown={(event) => handleDialogFormKey(event)}
    >
      <DialogBody>
        <DialogTitle>{target ? `Edit ${target.name}` : "Add compute target"}</DialogTitle>
        <DialogContent className={styles.fields}>
          {!target && (
            <Field label="Name" required>
              <Input
                appearance="underline"
                value={name}
                onChange={(_, data) => setName(data.value)}
              />
            </Field>
          )}
          <Field
            label="Destination"
            required
            hint={
              destinations.isPending
                ? "Loading destinations…"
                : known?.destinations.length === 0
                  ? "Register a destination in molq first."
                  : undefined
            }
            validationMessage={destinations.isError ? "Unable to load destinations." : undefined}
          >
            <Select
              appearance="underline"
              value={clusterId}
              onChange={(_, data) => setClusterId(data.value)}
            >
              <option value="">Choose a destination</option>
              {known?.destinations.map((destination) => (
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
            />
          </Field>
          {takesResources && (
            <JobFields value={resources} disabled={save.isPending} onChange={setResources} />
          )}
          {clusterId && (
            <>
              <Field label="Python" hint="The interpreter there that has molab installed.">
                <Input
                  appearance="underline"
                  value={python}
                  onChange={(_, data) => setPython(data.value)}
                />
              </Field>
              <Field label="Setup lines" hint="Shell lines each job runs first.">
                <Textarea
                  appearance="filled-darker"
                  value={setup}
                  resize="vertical"
                  onChange={(_, data) => setSetup(data.value)}
                />
              </Field>
            </>
          )}
          {save.error && (
            <ErrorBar
              sentence="Could not save the compute target."
              detail={apiErrorMessage(save.error, "The server refused.")}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button appearance="primary" type="submit" disabled={save.isPending || !complete}>
            {save.isPending ? "Saving…" : target ? "Save" : "Add target"}
          </Button>
        </DialogActions>
      </DialogBody>
    </form>
  );
};

export const TargetDialog = ({ trigger, ...form }: TargetDialogProps): JSX.Element => {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(_, data) => setOpen(data.open)}>
      <DialogTrigger disableButtonEnhancement>{trigger}</DialogTrigger>
      <DialogSurface>
        <TargetForm {...form} onClose={() => setOpen(false)} />
      </DialogSurface>
    </Dialog>
  );
};
