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
  Textarea,
  Tooltip,
} from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { type ReactElement, useCallback, useEffect, useState } from "react";
import { experimentsApi } from "@/api";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { TargetsService } from "@/api/generated/services/TargetsService";
import { parseWorkflowDocumentInput } from "@/app/components/workflowDocumentInput";
import { AddTargetDialog } from "@/app/settings/AddTargetDialog";
import { isSubmitShortcut } from "@/components/dialog/dialogKeys";
import { FailureMessage } from "@/components/FailureMessage";

const NO_TARGET_VALUE = "__none__";

interface CreateExperimentDialogProps {
  projectId: string;
  onExperimentCreated: () => void;
  open?: boolean;
  onDialogClosed?: () => void;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement | null;
}

export function CreateExperimentDialog({
  projectId,
  onExperimentCreated,
  open: controlledOpen,
  onOpenChange,
  onDialogClosed,
  trigger,
}: CreateExperimentDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [name, setName] = useState("");
  const [workflow, setWorkflow] = useState("");
  const [parameterError, setParameterError] = useState<string>();
  const [parameterSpace, setParameterSpace] = useState("{}");
  const [defaultTarget, setDefaultTarget] = useState<string>(NO_TARGET_VALUE);
  const [targets, setTargets] = useState<TargetResponse[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onOpenChange ?? setUncontrolledOpen;

  const refreshTargets = useCallback(async () => {
    try {
      const res = await TargetsService.listTargetsEndpoint();
      setTargets(res.targets);
    } catch {
      setTargets([]);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshTargets();
  }, [open, refreshTargets]);

  const [nameError, setNameError] = useState<string>();
  const handleSubmit = async () => {
    if (!name.trim()) {
      setNameError("Enter an experiment name.");
      return;
    }
    setNameError(undefined);
    const parsed = parseWorkflowDocumentInput(workflow);
    if (!parsed.ok) {
      setWorkflowError(parsed.error);
      return;
    }
    setWorkflowError(null);
    let parameters: Record<string, unknown>;
    try {
      parameters = JSON.parse(parameterSpace);
      if (!parameters || Array.isArray(parameters) || typeof parameters !== "object")
        throw new Error();
    } catch {
      setParameterError("Parameters must be a JSON object.");
      return;
    }
    setParameterError(undefined);
    setIsLoading(true);
    setError(null);

    try {
      await experimentsApi.createExperiment(projectId, {
        name: name.trim(),
        workflowSource: parsed.document,
        description: "",
        parameterSpace: parameters,
        defaultTarget: defaultTarget === NO_TARGET_VALUE ? null : defaultTarget,
      });

      setOpen(false);
      setName("");
      setWorkflow("");
      setParameterSpace("{}");
      setDefaultTarget(NO_TARGET_VALUE);
      onExperimentCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create experiment");
    } finally {
      setIsLoading(false);
    }
  };

  const opener =
    trigger === undefined ? (
      <Tooltip content="New experiment" relationship="label">
        <Button appearance="subtle" aria-label="New experiment" icon={<AddRegular />} />
      </Tooltip>
    ) : (
      trigger
    );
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
          <DialogTitle>New experiment</DialogTitle>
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
            <Field
              label="Workflow IR (JSON)"
              hint="Leave blank to start with an empty canvas."
              validationMessage={workflowError ?? undefined}
            >
              <Textarea
                appearance="filled-lighter"
                value={workflow}
                rows={4}
                onChange={(_, data) => {
                  setWorkflow(data.value);
                  setWorkflowError(null);
                }}
              />
            </Field>
            <Field label="Parameters (JSON)" validationMessage={parameterError}>
              <Textarea
                appearance="filled-lighter"
                value={parameterSpace}
                rows={4}
                onChange={(_, data) => {
                  setParameterSpace(data.value);
                  setParameterError(undefined);
                }}
              />
            </Field>
            <Field label="Default target">
              <Select
                appearance="underline"
                value={defaultTarget}
                onChange={(_, data) => setDefaultTarget(data.value)}
              >
                <option value={NO_TARGET_VALUE}>No default</option>
                {targets.map((target) => (
                  <option key={target.name} value={target.name}>
                    {target.name} ({target.isRemote ? "remote" : "local"})
                  </option>
                ))}
              </Select>
            </Field>
            <AddTargetDialog
              trigger={<Button icon={<AddRegular />}>Add new target</Button>}
              onCreated={(target) => {
                void refreshTargets();
                setDefaultTarget(target.name);
              }}
            />
            {error && (
              <FailureMessage title="Could not create the experiment">{error}</FailureMessage>
            )}
          </DialogContent>
          <DialogActions>
            <Button type="button" disabled={isLoading} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button appearance="primary" type="submit" disabled={isLoading}>
              {isLoading ? "Creating…" : "Create experiment"}
            </Button>
          </DialogActions>
        </DialogBody>
      </form>
    </DialogSurface>
  );
  return (
    <Dialog
      surfaceMotion={{
        onMotionFinish: (_, { direction }) => {
          if (direction === "exit" && onDialogClosed) requestAnimationFrame(onDialogClosed);
        },
      }}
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
