import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  makeStyles,
  Select,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { isValidElement, type ReactNode, useCallback, useEffect, useState } from "react";
import { runsApi } from "@/api";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { ExperimentsService } from "@/api/generated/services/ExperimentsService";
import { TargetsService } from "@/api/generated/services/TargetsService";
import { ParametersForm } from "@/app/runs/ParametersForm";
import {
  type InputField,
  parseInputSchema,
  SchemaForm,
  schemaDefaults,
} from "@/app/runs/SchemaForm";
import { AddTargetDialog } from "@/app/settings/AddTargetDialog";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
  },
  createRunDialogGrid: {
    display: "grid",
    gap: tokens.spacingHorizontalXS,
  },
  createRunDialogCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  select: {
    minWidth: "0",
    flex: "1",
  },
  detail: {
    fontWeight: tokens.fontWeightMedium,
  },
  createRunDialogCaption2: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground2,
  },
});

const NO_TARGET_VALUE = "__none__";

interface CreateRunDialogProps {
  projectId: string;
  experimentId: string;
  workflowFile: string;
  /** Called with the new run id so the parent can navigate into it. */
  onRunCreated: (runId: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  /** The values the form starts from (another run's), read when the dialog mounts. */
  initialParameters?: Record<string, unknown>;
  /** Asset ids the run is given, separated by spaces, read when the dialog mounts. */
  initialInputs?: string;
}

const NO_PARAMETERS: Record<string, unknown> = {};

export function CreateRunDialog({
  projectId,
  experimentId,
  workflowFile,
  onRunCreated,
  open: controlledOpen,
  onOpenChange,
  trigger,
  initialParameters = NO_PARAMETERS,
  initialInputs = "",
}: CreateRunDialogProps) {
  const layoutStyles = useLayoutStyles();

  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [startFrom] = useState(initialParameters);
  const [parameters, setParameters] = useState(startFrom);
  const [assetInputs, setAssetInputs] = useState(initialInputs);
  const [inputSchema, setInputSchema] = useState<InputField[] | null>(null);
  const [target, setTarget] = useState<string>(NO_TARGET_VALUE);
  const [targets, setTargets] = useState<TargetResponse[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    void ExperimentsService.getExperiment(projectId, experimentId)
      .then((exp) => {
        if (exp.defaultTarget) setTarget(exp.defaultTarget);
        const schema = parseInputSchema(exp.workflow);
        setInputSchema(schema);
        if (schema) setParameters({ ...schemaDefaults(schema), ...startFrom });
      })
      .catch(() => {
        // experiment may not yet be readable; ignore
      });
  }, [open, projectId, experimentId, refreshTargets, startFrom]);

  const handleSubmit = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const created = await runsApi.createScopedRun(projectId, experimentId, {
        params: parameters,
        inputs: assetInputs.split(/[\s,]+/).filter(Boolean),
        target: target === NO_TARGET_VALUE ? null : target,
      });

      setOpen(false);
      setParameters(startFrom);
      setAssetInputs("");
      setTarget(NO_TARGET_VALUE);
      onRunCreated(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create");
    } finally {
      setIsLoading(false);
    }
  };

  const opener =
    trigger === undefined ? (
      <Tooltip content="New run" relationship="label">
        <Button
          appearance="subtle"
          size="small"
          aria-label="New run"
          icon={<AddRegular className={layoutStyles.icon} />}
        />
      </Tooltip>
    ) : (
      trigger
    );
  const surface = (
    <DialogSurface key="surface">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!isLoading) void handleSubmit();
        }}
        onKeyDown={(event) => handleDialogFormKey(event)}
      >
        <DialogBody>
          <DialogTitle>New run</DialogTitle>
          <DialogContent>
            <div className={layoutStyles.grid}>
              <Label htmlFor="run-workflow">Workflow</Label>
              <Input appearance="underline" id="run-workflow" value={workflowFile} disabled />
            </div>
            <div className={layoutStyles.grid}>
              <p className={layoutStyles.caption}>{inputSchema ? "Inputs" : "Parameters"}</p>
              {inputSchema ? (
                <SchemaForm schema={inputSchema} value={parameters} onChange={setParameters} />
              ) : (
                <ParametersForm value={parameters} onChange={setParameters} />
              )}
            </div>
            <div className={layoutStyles.grid}>
              <Label htmlFor="run-assets">Assets</Label>
              <div className={layoutStyles.createRunDialogGrid}>
                <Input
                  appearance="underline"
                  id="run-assets"
                  value={assetInputs}
                  onChange={(event) => setAssetInputs(event.target.value)}
                  placeholder="Asset ids, separated by space"
                />
                <p className={layoutStyles.createRunDialogCaption}>
                  Files this run opens. Each id is bound into the root task as a path.
                </p>
              </div>
            </div>
            <div className={layoutStyles.grid}>
              <Label htmlFor="run-target">Target</Label>
              <div className={layoutStyles.row}>
                <Select
                  appearance="underline"
                  value={target}
                  id="run-target"
                  className={layoutStyles.select}
                  onChange={(_, data) => setTarget(data.value)}
                >
                  <option value={NO_TARGET_VALUE}>No target (local)</option>
                  {targets.map((t) => (
                    <option key={t.name} value={t.name}>
                      <span className={layoutStyles.row}>
                        <span className={layoutStyles.detail}>{t.name}</span>
                        <span className={layoutStyles.createRunDialogCaption2}>
                          {t.isRemote ? "remote" : "local"}
                        </span>
                      </span>
                    </option>
                  ))}
                </Select>
                <AddTargetDialog
                  trigger={
                    <Button
                      appearance="subtle"
                      size="small"
                      aria-label="Add new target"
                      title="Add new target"
                      icon={<AddRegular className={layoutStyles.icon} />}
                    />
                  }
                  onCreated={(t) => {
                    void refreshTargets();
                    setTarget(t.name);
                  }}
                />
              </div>
            </div>
            {error && <ErrorBar sentence="Could not create the run." detail={error} />}
          </DialogContent>
          <DialogActions>
            <Button type="button" disabled={isLoading} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button appearance="primary" type="submit" disabled={isLoading}>
              {isLoading ? "Creating…" : "Create run"}
            </Button>
          </DialogActions>
        </DialogBody>
      </form>
    </DialogSurface>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!isLoading) setOpen(data.open);
      }}
    >
      {isValidElement(opener)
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
