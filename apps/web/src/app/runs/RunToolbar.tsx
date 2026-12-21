import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Label,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Select,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  AddRegular,
  ArrowDownloadRegular,
  CopyRegular,
  MoreHorizontalRegular,
  PlayRegular,
  ProhibitedRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { isValidElement, type JSX, useEffect, useMemo, useState } from "react";
import { runsApi } from "@/api";
import type { ExecutionAttemptCreateRequest } from "@/api/generated/models/ExecutionAttemptCreateRequest";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { TargetsService } from "@/api/generated/services/TargetsService";
import { usePermissions } from "@/app/auth";
import { HarvestDialog } from "@/app/components/HarvestDialog";
import {
  bypassCacheFor,
  canCancel,
  canHarvest,
  defaultExecutionMode,
  type ExecutionModeValue,
  executionModeOptions,
} from "@/app/runs/runLifecycle";
import type { RunSummary } from "@/app/types";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { toast } from "@/components/ui/toast";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  runToolbarIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalL,
  },
  runToolbarGrid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runToolbarGrid2: {
    display: "grid",
    gap: tokens.spacingHorizontalXS,
  },
  identifier: {
    wordBreak: "break-all",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runToolbarCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  runToolbarIdentifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  runToolbarRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
  },
  button: {
    color: tokens.colorStatusDangerForeground1,
    "&:hover": {
      backgroundColor: tokens.colorStatusDangerBackground1,
      color: tokens.colorStatusDangerForeground1,
    },
  },
  runToolbarIcon2: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  menuPopover: {
    width: ui.column.identity,
  },
});

export interface RunToolbarProps {
  run: RunSummary;
  selectedExecutionId: string | null;
  onRefresh: () => void;
  onCancel: () => Promise<void>;
  onDispatched?: (executionId: string) => void;
  onHarvested?: (path: string) => void;
  /** A Preview's Resume (`?attempt=new`): open the dialog with Resume chosen. */
  resumeRequested?: boolean;
  onResumeRequestHandled?: () => void;
}

export function RunToolbar({
  run,
  selectedExecutionId,
  onRefresh,
  onCancel,
  onDispatched,
  onHarvested,
  resumeRequested = false,
  onResumeRequestHandled,
}: RunToolbarProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const { writeDeniedReason } = usePermissions();
  const selectedExecution = run.executionHistory.find(
    (execution) => execution.executionId === selectedExecutionId,
  );
  const latestExecution = run.executionHistory[run.executionHistory.length - 1];
  const attempts = run.executionHistory.length;
  const predecessor = selectedExecution ?? latestExecution ?? null;
  const basedOnStatus = predecessor?.status ?? null;
  const blockingExecution =
    [...run.executionHistory].reverse().find((execution) => canCancel(execution.status)) ?? null;
  const blockingExecutionId =
    blockingExecution && blockingExecution.executionId !== predecessor?.executionId
      ? blockingExecution.executionId
      : null;
  const modeOptions = useMemo(
    () => executionModeOptions({ attempts, basedOnStatus, blockingExecutionId }),
    [attempts, basedOnStatus, blockingExecutionId],
  );
  const canCancelSelected = selectedExecution ? canCancel(selectedExecution.status) : false;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ExecutionModeValue>(defaultExecutionMode(modeOptions));
  const [bypassCache, setBypassCache] = useState(false);
  const [target, setTarget] = useState("local");
  const [targets, setTargets] = useState<TargetResponse[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    TargetsService.listTargetsEndpoint()
      .then((response) => {
        if (cancelled) return;
        setTargets(response.targets);
        const names = response.targets.map((item) => item.name);
        setTarget(names.includes("local") ? "local" : (names[0] ?? "local"));
      })
      .catch(() => {
        if (!cancelled) setTargets([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!resumeRequested) return;
    onResumeRequestHandled?.();
    // A viewer without write access gets no form that can only fail; an
    // already-open dialog keeps the mode its user chose.
    if (writeDeniedReason || open) return;
    setMode(
      modeOptions.some((option) => option.value === "resume" && option.enabled)
        ? "resume"
        : defaultExecutionMode(modeOptions),
    );
    setOpen(true);
  }, [resumeRequested, onResumeRequestHandled, writeDeniedReason, open, modeOptions]);

  const selectedMode = useMemo(
    () => modeOptions.find((item) => item.value === mode),
    [mode, modeOptions],
  );

  const createExecution = async (): Promise<void> => {
    if (!selectedMode?.enabled) return;
    setBusy(true);
    setError(null);
    try {
      const execution = await runsApi.createExecution(run.projectId, run.experimentId, run.id, {
        mode: mode as ExecutionAttemptCreateRequest.mode,
        ...(selectedExecutionId ? { basedOnExecutionId: selectedExecutionId } : {}),
        bypassCache: bypassCacheFor(mode, bypassCache),
        target,
      });
      setOpen(false);
      toast.success("Execution created");
      onRefresh();
      onDispatched?.(execution.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const changeOpen = (next: boolean) => {
    if (next) setMode(defaultExecutionMode(modeOptions));
    setOpen(next);
    if (!next) setError(null);
  };
  const opener = (
    <Button
      appearance="subtle"
      size="small"
      aria-label="Create execution"
      title={writeDeniedReason ?? "Create execution"}
      disabled={Boolean(writeDeniedReason)}
    >
      {run.executionHistory.length === 0 ? (
        <PlayRegular className={layoutStyles.icon} />
      ) : (
        <AddRegular className={layoutStyles.runToolbarIcon} />
      )}
    </Button>
  );
  const surface = (
    <DialogSurface key="surface">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!(!selectedMode?.enabled || busy)) void createExecution();
        }}
        onKeyDown={(event) => handleDialogFormKey(event)}
      >
        <DialogBody>
          <DialogTitle>New attempt</DialogTitle>
          <DialogContent>
            <p>
              Run parameters and scientific inputs are immutable. This creates one new physical
              attempt.
            </p>
            <div className={layoutStyles.grid}>
              <div className={layoutStyles.runToolbarGrid}>
                <Label htmlFor="execution-mode">Mode</Label>
                <Select
                  appearance="underline"
                  value={mode}
                  id="execution-mode"
                  onChange={(_, { value }) => setMode(value as ExecutionModeValue)}
                >
                  {modeOptions.map((item) => (
                    <option key={item.value} value={item.value} disabled={!item.enabled}>
                      {item.label}
                    </option>
                  ))}
                </Select>
                <p className={layoutStyles.caption}>
                  {selectedMode?.reason ?? selectedMode?.description}
                </p>
              </div>
              <div className={layoutStyles.runToolbarGrid2}>
                <Label>Based on execution</Label>
                <p className={layoutStyles.identifier}>
                  {selectedExecution
                    ? selectedExecution.executionId
                    : latestExecution
                      ? `Latest execution (${latestExecution.executionId})`
                      : "This run has no attempt yet."}
                </p>
                {blockingExecutionId ? (
                  <p className={layoutStyles.runToolbarCaption}>
                    <span className={layoutStyles.runToolbarIdentifier}>{blockingExecutionId}</span>{" "}
                    is still running. Stop it before starting another attempt.
                  </p>
                ) : null}
              </div>
              <div className={layoutStyles.runToolbarRow}>
                <Checkbox
                  id="bypass-cache"
                  checked={mode === "reproduce" || bypassCache}
                  disabled={mode === "reproduce"}
                  onChange={(_, { checked: value }) => setBypassCache(value === true)}
                />
                <div className={layoutStyles.runToolbarGrid2}>
                  <Label htmlFor="bypass-cache">Recompute everything (bypass cache)</Label>
                  {mode === "reproduce" && (
                    <p className={layoutStyles.caption}>Reproduce always bypasses the cache</p>
                  )}
                </div>
              </div>
              <div className={layoutStyles.runToolbarGrid}>
                <Label htmlFor="execution-target">Target</Label>
                <Select
                  appearance="underline"
                  value={target}
                  id="execution-target"
                  onChange={(_, data) => setTarget(data.value)}
                >
                  {targets.length === 0 && <option value="local">local</option>}
                  {targets.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            {error && <ErrorBar sentence="Could not update the run." detail={error} />}
          </DialogContent>
          <DialogActions>
            <Button type="button" disabled={busy} onClick={() => changeOpen(false)}>
              Cancel
            </Button>
            <Button appearance="primary" type="submit" disabled={!selectedMode?.enabled || busy}>
              {busy ? "Creating…" : "Create attempt"}
            </Button>
          </DialogActions>
        </DialogBody>
      </form>
    </DialogSurface>
  );
  return (
    <div className={layoutStyles.row}>
      <Dialog
        open={open}
        onOpenChange={(_, data) => {
          if (!busy) changeOpen(data.open);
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

      {canHarvest(run.status) && onHarvested && (
        <HarvestDialog
          projectId={run.projectId}
          experimentId={run.experimentId}
          runId={run.id}
          onHarvested={onHarvested}
        />
      )}

      {selectedExecution && canCancelSelected && (
        <Tooltip
          content={writeDeniedReason ?? `Stop ${selectedExecution.executionId}`}
          relationship="label"
        >
          <Button
            className={layoutStyles.button}
            onClick={() => void onCancel()}
            appearance="subtle"
            size="small"
            aria-label={`Stop ${selectedExecution.executionId}`}
            icon={<ProhibitedRegular className={layoutStyles.runToolbarIcon} />}
            disabled={Boolean(writeDeniedReason)}
          />
        </Tooltip>
      )}

      <Menu>
        <Tooltip content="More" relationship="label">
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              size="small"
              aria-label="More"
              icon={<MoreHorizontalRegular className={layoutStyles.runToolbarIcon2} />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover className={layoutStyles.menuPopover}>
          <MenuList>
            <MenuItem>
              <a href={runsApi.exportUrl(run.projectId, run.experimentId, run.id)} download>
                <ArrowDownloadRegular className={layoutStyles.runToolbarIcon} /> Export run
              </a>
            </MenuItem>
            <MenuItem onClick={() => void navigator.clipboard.writeText(run.id)}>
              <CopyRegular className={layoutStyles.runToolbarIcon} /> Copy run ID
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </div>
  );
}
