/**
 * New attempt (Figma L04-9, L13 dialog): the mode as a segmented choice with
 * one sentence of what it will do, the attempt it is based on, the target, and
 * whether to recompute everything. Resume is preselected after a failure. The
 * run's parameters and inputs are immutable; this creates one new attempt.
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
  Label,
  makeStyles,
  mergeClasses,
  Select,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { runsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import type { ExecutionAttemptCreateRequest } from "@/api/generated/models/ExecutionAttemptCreateRequest";
import { attemptTarget, clockOf } from "@/app/renderers/run/runStory";
import { JobFields } from "@/app/runs/JobFields";
import { type ResourceOptions, startingOptions, submittedJob } from "@/app/runs/jobOptions";
import {
  bypassCacheFor,
  canCancel,
  type ExecutionModeValue,
  executionModeOptions,
  isTerminalStatus,
} from "@/app/runs/runLifecycle";
import { executionJournalQueryOptions } from "@/app/state/entityQueries";
import { targetsQueryOptions, useJobTarget } from "@/app/state/targets";
import { normalizeStatus, statusWord } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { ui } from "@/lib/ui-tokens";

import { normalizeTaskGraph } from "@/plugins/workflow/flowgram-document";

const useLayoutStyles = makeStyles({
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalL,
  },
  newAttemptDialogGrid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
  fieldset: {
    display: "flex",
    width: "max-content",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    padding: tokens.spacingHorizontalXXS,
  },
  text: {
    height: ui.row.compact,
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  button: {
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  newAttemptDialogButton: {
    "&:disabled": {
      opacity: ui.opacity.muted,
    },
    "&:disabled:hover": {
      color: tokens.colorNeutralForeground2,
    },
  },
  newAttemptDialogText: {
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  select: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  newAttemptDialogCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  label: {
    fontWeight: tokens.fontWeightRegular,
  },
});

/** What the dialog opens with: a mode, and for "from scratch" the cache bypassed. */
export interface NewAttemptRequest {
  mode: ExecutionModeValue;
  bypassCache?: boolean;
}

const MODE_LABEL: Record<ExecutionModeValue, string> = {
  initial: "Start",
  resume: "Resume",
  rerun: "Rerun",
  reproduce: "Reproduce",
};

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** One sentence of what the chosen mode will do, read off the base attempt's journal. */
const modeSentence = (
  mode: ExecutionModeValue,
  base: ExecutionRecordSummary | null,
  tasks: readonly { label?: string; id: string; status?: string }[],
  bypass: boolean,
): string => {
  const id = base?.executionId ?? "the latest attempt";
  if (mode === "initial") return "Run every task for the first time.";
  if (mode === "reproduce")
    return `Recompute every task to check ${id} reproduces; the cache is bypassed.`;
  if (mode === "rerun") {
    return bypass
      ? "Run every task again from scratch."
      : "Run the same definition again; unchanged tasks may come from the cache.";
  }
  const done = tasks.filter((task) => normalizeStatus(task.status ?? "") === "succeeded");
  const rest = tasks.length - done.length;
  if (tasks.length === 0) return `Continue from ${id}: finished tasks are reused.`;
  const reused =
    done.length === 0
      ? "nothing is reused"
      : done.length === 1
        ? `${done[0]?.label || done[0]?.id} is reused`
        : `${plural(done.length, "task")} are reused`;
  return `Continue from ${id}: ${reused}, ${plural(rest, "task")} run again.`;
};

export interface NewAttemptDialogProps {
  run: RunSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The mode it opens on; the best enabled one when absent. */
  request: NewAttemptRequest | null;
  /** The attempt the page shows: the default base when it is finished. */
  pageExecutionId: string | null;
  onCreated: (execution: { id: string; target: string }) => void;
}

export function NewAttemptDialog({
  run,
  open,
  onOpenChange,
  request,
  pageExecutionId,
  onCreated,
}: NewAttemptDialogProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const history = run.executionHistory;
  const finished = useMemo(
    () => [...history].reverse().filter((execution) => isTerminalStatus(execution.status)),
    [history],
  );
  const blocking = [...history].reverse().find((execution) => canCancel(execution.status)) ?? null;
  const defaultBase =
    finished.find((execution) => execution.executionId === pageExecutionId) ?? finished[0] ?? null;
  const [baseId, setBaseId] = useState<string | null>(null);
  const base = finished.find((execution) => execution.executionId === baseId) ?? defaultBase;
  const options = executionModeOptions({
    attempts: history.length,
    basedOnStatus: base?.status ?? null,
    blockingExecutionId: blocking?.executionId ?? null,
  });
  const preferred = (): ExecutionModeValue => {
    const enabled = (value: ExecutionModeValue) =>
      options.find((option) => option.value === value)?.enabled;
    if (request && enabled(request.mode)) return request.mode;
    if (enabled("initial")) return "initial";
    if (enabled("resume")) return "resume";
    if (enabled("rerun")) return "rerun";
    return options.find((option) => option.enabled)?.value ?? "rerun";
  };
  const [chosen, setChosen] = useState<ExecutionModeValue | null>(null);
  const mode = chosen ?? preferred();
  const [bypassChosen, setBypassChosen] = useState<boolean | null>(null);
  const bypass = bypassChosen ?? Boolean(request?.bypassCache);
  const [targetChosen, setTargetChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targets = useQuery({ ...targetsQueryOptions(), enabled: open });
  const targetNames = (targets.data ?? []).map((target) => target.name);
  // Where it last ran, else where the run was made for.
  const baseTarget = attemptTarget(base ?? undefined) ?? run.target ?? null;
  const target =
    targetChosen ??
    (baseTarget && targetNames.includes(baseTarget)
      ? baseTarget
      : targetNames.includes("local")
        ? "local"
        : (targetNames[0] ?? "local"));
  const { target: jobTarget, takesResources } = useJobTarget(target, open);
  const [optionsChosen, setOptionsChosen] = useState<ResourceOptions | null>(null);
  const jobOptions = optionsChosen ?? startingOptions(jobTarget, base);

  const journal = useQuery({
    ...executionJournalQueryOptions(
      run.projectId,
      run.experimentId,
      run.id,
      base?.executionId ?? "",
    ),
    enabled: open && base !== null,
  });
  const tasks = journal.data ? normalizeTaskGraph(journal.data).task_configs : [];
  const selected = options.find((option) => option.value === mode);
  // Resume first: after a failure it is the usual next step (L04-9).
  const ORDER: ExecutionModeValue[] = ["initial", "resume", "rerun", "reproduce"];
  const choices = options
    .filter((option) => option.value !== "initial" || history.length === 0)
    .sort((left, right) => ORDER.indexOf(left.value) - ORDER.indexOf(right.value));

  const reset = (): void => {
    setBaseId(null);
    setChosen(null);
    setBypassChosen(null);
    setTargetChosen(null);
    setOptionsChosen(null);
    setError(null);
  };

  const create = async (): Promise<void> => {
    if (!selected?.enabled) return;
    setBusy(true);
    setError(null);
    try {
      const execution = await runsApi.createExecution(run.projectId, run.experimentId, run.id, {
        mode: mode as ExecutionAttemptCreateRequest.mode,
        ...(base ? { basedOnExecutionId: base.executionId } : {}),
        bypassCache: bypassCacheFor(mode, bypass),
        target,
        ...submittedJob(jobTarget, takesResources, jobOptions),
      });
      onOpenChange(false);
      reset();
      onCreated({ id: execution.id, target });
    } catch (reason) {
      setError(apiErrorMessage(reason, "The server refused."));
    } finally {
      setBusy(false);
    }
  };

  const changeOpen = (next: boolean) => {
    onOpenChange(next);
    if (!next) reset();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!busy) changeOpen(data.open);
      }}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!(!selected?.enabled || busy)) void create();
          }}
          onKeyDown={(event) => handleDialogFormKey(event)}
        >
          <DialogBody>
            <DialogTitle>New attempt</DialogTitle>
            <DialogContent>
              <div className={layoutStyles.grid}>
                {choices.length > 1 ? (
                  <div className={layoutStyles.newAttemptDialogGrid}>
                    <Label id="attempt-mode-label">Mode</Label>
                    <fieldset
                      aria-labelledby="attempt-mode-label"
                      className={layoutStyles.fieldset}
                    >
                      {choices.map((option) => (
                        <Button
                          appearance="transparent"
                          key={option.value}
                          type="button"
                          aria-pressed={option.value === mode}
                          disabled={!option.enabled}
                          title={option.reason ?? option.description}
                          onClick={() => setChosen(option.value)}
                          className={mergeClasses(
                            layoutStyles.text,
                            layoutStyles.button,
                            layoutStyles.newAttemptDialogButton,
                            option.value === mode && layoutStyles.newAttemptDialogText,
                          )}
                        >
                          {MODE_LABEL[option.value]}
                        </Button>
                      ))}
                    </fieldset>
                    <p className={layoutStyles.caption}>
                      {selected?.enabled
                        ? modeSentence(mode, base, tasks, bypass)
                        : (selected?.reason ?? selected?.description)}
                    </p>
                  </div>
                ) : null}
                {finished.length > 0 ? (
                  <div className={layoutStyles.newAttemptDialogGrid}>
                    <Label htmlFor="attempt-base">Based on</Label>
                    <Select
                      appearance="underline"
                      value={base?.executionId ?? ""}
                      id="attempt-base"
                      className={layoutStyles.select}
                      onChange={(_, { value }) => {
                        if (!value) return;
                        setBaseId(value);
                        setChosen(null);
                        setOptionsChosen(null);
                      }}
                    >
                      {finished.map((execution) => (
                        <option
                          key={execution.executionId}
                          value={execution.executionId}
                          className={layoutStyles.select}
                        >
                          {[
                            execution.executionId,
                            statusWord(execution.status).toLowerCase(),
                            clockOf(execution.startedAt ?? execution.createdAt),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                {blocking ? (
                  <p className={layoutStyles.newAttemptDialogCaption}>
                    <span className={layoutStyles.select}>{blocking.executionId}</span> is still{" "}
                    {statusWord(blocking.status).toLowerCase()}. Stop it before starting another
                    attempt.
                  </p>
                ) : null}
                <div className={layoutStyles.newAttemptDialogGrid}>
                  <Label htmlFor="attempt-target">Target</Label>
                  <Select
                    appearance="underline"
                    value={target}
                    id="attempt-target"
                    onChange={(_, { value }) => {
                      if (!value) return;
                      setTargetChosen(value);
                      setOptionsChosen(null);
                    }}
                  >
                    {targetNames.length === 0 ? <option value="local">local</option> : null}
                    {targetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </Select>
                </div>
                {takesResources ? (
                  <JobFields value={jobOptions} disabled={busy} onChange={setOptionsChosen} />
                ) : null}
                <div className={layoutStyles.row}>
                  <Checkbox
                    id="attempt-bypass-cache"
                    checked={mode === "reproduce" || bypass}
                    disabled={mode === "reproduce"}
                    onChange={(_, { checked: value }) => setBypassChosen(value === true)}
                  />
                  <Label htmlFor="attempt-bypass-cache" className={layoutStyles.label}>
                    Recompute everything (bypass cache)
                  </Label>
                </div>
              </div>
              {error && <ErrorBar sentence="Could not start the attempt." detail={error} />}
            </DialogContent>
            <DialogActions>
              <Button type="button" disabled={busy} onClick={() => changeOpen(false)}>
                Cancel
              </Button>
              <Button appearance="primary" type="submit" disabled={!selected?.enabled || busy}>
                {busy ? "Creating…" : history.length === 0 ? "Start" : "Create attempt"}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
