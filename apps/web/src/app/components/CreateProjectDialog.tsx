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
  Tooltip,
} from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { useState } from "react";
import { projectsApi } from "@/api";
import { isSubmitShortcut } from "@/components/dialog/dialogKeys";
import { FailureMessage } from "@/components/FailureMessage";

interface CreateProjectDialogProps {
  onProjectCreated: () => void;
  /** When set, the trigger is disabled and hover explains why. */
  writeDeniedReason?: string | null;
  /** Controlled open (e.g. from tree context menu). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Show the header + button. Default true. */
  showTrigger?: boolean;
}

export function CreateProjectDialog({
  onProjectCreated,
  writeDeniedReason,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  showTrigger = true,
}: CreateProjectDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = controlledOnOpenChange ?? setUncontrolledOpen;
  const [name, setName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [nameError, setNameError] = useState<string>();
  const handleSubmit = async () => {
    if (!name.trim()) {
      setNameError("Enter a project name.");
      return;
    }
    setNameError(undefined);
    if (writeDeniedReason) return;
    setIsLoading(true);
    setError(null);

    try {
      await projectsApi.createProject({
        name: name.trim(),
        description: "",
      });

      setOpen(false);
      setName("");
      onProjectCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setIsLoading(false);
    }
  };

  const opener = showTrigger ? (
    <Tooltip content="New project" relationship="label">
      <Button
        appearance="subtle"
        aria-label="New project"
        disabledFocusable={Boolean(writeDeniedReason)}
        icon={<AddRegular />}
      />
    </Tooltip>
  ) : null;
  const surface = (
    <DialogSurface key="surface">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!isLoading) void handleSubmit();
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
          <DialogTitle>New project</DialogTitle>
          <DialogContent>
            <Field label="Name" required validationMessage={nameError}>
              <Input
                appearance="underline"
                value={name}
                onChange={(_, data) => {
                  setName(data.value);
                  setNameError(undefined);
                }}
              />
            </Field>
            {error && <FailureMessage title="Could not create the project">{error}</FailureMessage>}
          </DialogContent>
          <DialogActions>
            <Button type="button" disabled={isLoading} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button appearance="primary" type="submit" disabled={isLoading}>
              {isLoading ? "Creating…" : "Create project"}
            </Button>
          </DialogActions>
        </DialogBody>
      </form>
    </DialogSurface>
  );
  if (opener && writeDeniedReason)
    return (
      <Tooltip content={writeDeniedReason} relationship="description">
        {opener}
      </Tooltip>
    );
  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!isLoading) setOpen(data.open);
      }}
    >
      {opener
        ? [
            <DialogTrigger key="open" disableButtonEnhancement>
              {opener}
            </DialogTrigger>,
            surface,
          ]
        : surface}
    </Dialog>
  );
}
