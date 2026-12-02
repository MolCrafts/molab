/**
 * Review, then remove, the bulk directories of sealed attempts.
 *
 * Plan and apply are the same endpoint. Apply is enabled only after a plan
 * comes back with something to delete.
 */
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { DeleteRegular } from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import { runsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import type { RunPruneResponse } from "@/api/generated/models/RunPruneResponse";
import { TERMINAL_STATUSES } from "@/app/runs/runLifecycle";
import type { RunSummary } from "@/app/types";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { FailureMessage } from "@/components/FailureMessage";

import { toast } from "@/components/ui/toast";

const useLayoutStyles = makeStyles({
  ul: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
  li: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  label: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  text: {
    color: tokens.colorNeutralForeground2,
  },
  pruneDialogUl: {
    display: "grid",
    gap: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  pruneDialogIdentifier: {
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground1,
  },
});

export interface PruneDialogProps {
  run: RunSummary;
  onPruned?: () => void;
}

export const PruneDialog = ({ run, onPruned }: PruneDialogProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const terminal = run.executionHistory.filter((execution) =>
    TERMINAL_STATUSES.has(execution.status.toLowerCase()),
  );
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(() =>
    terminal.map((item) => item.executionId),
  );
  const [plan, setPlan] = useState<RunPruneResponse | null>(null);
  const [busy, setBusy] = useState<"plan" | "apply" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = (next: boolean): void => {
    if (next) {
      setSelected(terminal.map((item) => item.executionId));
      setPlan(null);
      setError(null);
    }
    setOpen(next);
  };

  const review = async (): Promise<void> => {
    setBusy("plan");
    setError(null);
    setPlan(null);
    try {
      setPlan(
        await runsApi.prune(run.projectId, run.experimentId, run.id, {
          executionIds: selected,
          apply: false,
        }),
      );
    } catch (err) {
      setError(apiErrorMessage(err, "Could not plan the prune."));
    } finally {
      setBusy(null);
    }
  };

  const apply = async (): Promise<void> => {
    setBusy("apply");
    setError(null);
    try {
      const applied = await runsApi.prune(run.projectId, run.experimentId, run.id, {
        executionIds: selected,
        apply: true,
      });
      toast.success(`${applied.removed ?? 0} directories removed`);
      setOpen(false);
      onPruned?.();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not prune."));
    } finally {
      setBusy(null);
    }
  };

  const removable = plan?.entries.reduce((count, entry) => count + entry.dirs.length, 0) ?? 0;

  return (
    <>
      <Button
        icon={<DeleteRegular aria-hidden />}
        type="button"
        onClick={() => reset(true)}
        appearance="subtle"
        size="small"
        disabled={terminal.length === 0}
        title={terminal.length === 0 ? "No sealed attempt to prune." : undefined}
      >
        Prune
      </Button>
      <Dialog
        open={open}
        modalType="alert"
        onOpenChange={(_, data) => {
          if (!(busy === "apply")) reset(data.open);
        }}
      >
        <DialogSurface>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (!(busy !== null || removable === 0 || busy === "apply")) void apply();
            }}
            onKeyDown={(event) => handleDialogFormKey(event)}
          >
            <DialogBody>
              <DialogTitle>Prune bulk files</DialogTitle>
              <DialogContent>
                <p>Removes out, work, jobs, and checkpoints. The attempt record stays.</p>
                <ul className={layoutStyles.ul}>
                  {terminal.map((execution) => {
                    const checked = selected.includes(execution.executionId);
                    return (
                      <li key={execution.executionId} className={layoutStyles.li}>
                        <Checkbox
                          id={`prune-${execution.executionId}`}
                          checked={checked}
                          onChange={(_, { checked: value }) => {
                            setPlan(null);
                            setSelected((current) =>
                              value
                                ? [...current, execution.executionId]
                                : current.filter((id) => id !== execution.executionId),
                            );
                          }}
                        />
                        <label
                          htmlFor={`prune-${execution.executionId}`}
                          className={layoutStyles.label}
                        >
                          <span className={layoutStyles.identifier}>{execution.executionId}</span>
                          <span className={layoutStyles.text}> {execution.status}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <Button
                  type="button"
                  disabled={busy !== null || selected.length === 0}
                  onClick={() => void review()}
                  appearance="secondary"
                  size="medium"
                >
                  {busy === "plan" ? "Reviewing…" : "Review"}
                </Button>
                {plan ? (
                  <ul className={layoutStyles.pruneDialogUl}>
                    {plan.entries.map((entry) => (
                      <li key={entry.executionId}>
                        <span className={layoutStyles.pruneDialogIdentifier}>
                          {entry.executionId}
                        </span>
                        {entry.dirs.length > 0 ? ` ${entry.dirs.join(", ")}` : " nothing to remove"}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {error && <FailureMessage title="Could not prune the runs">{error}</FailureMessage>}
              </DialogContent>
              <DialogActions>
                <Button type="button" disabled={busy === "apply"} onClick={() => reset(false)}>
                  Cancel
                </Button>
                <Button
                  appearance="primary"
                  type="submit"
                  disabled={busy !== null || removable === 0 || busy === "apply"}
                >
                  {busy === "apply" ? "Removing…" : "Remove files"}
                </Button>
              </DialogActions>
            </DialogBody>
          </form>
        </DialogSurface>
      </Dialog>
    </>
  );
};
