import { ui } from "@/lib/ui-tokens";
/**
 * Resume (and Continue training) as one confirmation (Run · Resume dialog
 * states): what molab submits, from which checkpoint, to which target. Three
 * states — confirm, submitting, submit failed — and the earlier attempt stays
 * as it is in every one of them. A rerun that already did the work is said
 * before the commit button, not after.
 */

import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Link,
  makeStyles,
  Spinner,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { ErrorCircle16Filled, InfoRegular } from "@fluentui/react-icons";
import { useMutation } from "@tanstack/react-query";
import { type JSX, useState } from "react";
import { runsApi } from "@/api";
import { ApiError } from "@/api/generated";
import { ExecutionAttemptCreateRequest } from "@/api/generated/models/ExecutionAttemptCreateRequest";
import { attemptTarget } from "@/app/renderers/run/runStory";
import { runLabel } from "@/app/runs/runTitle";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { buildRunLabel, formatStep } from "@/lib/format";
import { attemptHost, type MetricFacts, stepLimit } from "./runOps";

const useStyles = makeStyles({
  surface: { maxWidth: ui.measure.flyout },
  button: { whiteSpace: "nowrap" },
  title: { fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500 },
  content: { display: "grid", gap: tokens.spacingVerticalL },
  lead: { margin: 0 },
  facts: {
    display: "grid",
    gridTemplateColumns: `${ui.column.value} minmax(0, 1fr)`,
    margin: 0,
    ...shorthands.borderTop(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  term: {
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  detail: {
    margin: 0,
    paddingBlock: tokens.spacingVerticalS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  note: {
    display: "flex",
    gap: tokens.spacingHorizontalS,
    margin: 0,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  noteIcon: { flexShrink: 0, marginTop: ui.marker.hairline, color: tokens.colorNeutralForeground3 },
  submitting: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  failed: {
    display: "grid",
    gridTemplateColumns: `${ui.glyph.regular} minmax(0, 1fr)`,
    columnGap: tokens.spacingHorizontalS,
  },
  failedTitle: { fontWeight: tokens.fontWeightSemibold },
  failedText: {
    gridColumn: "2",
    margin: 0,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  message: {
    gridColumn: "2",
    margin: 0,
    marginTop: tokens.spacingVerticalXS,
    padding: tokens.spacingHorizontalS,
    whiteSpace: "pre-wrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
  },
  link: {
    gridColumn: "2",
    justifySelf: "start",
    marginTop: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
  },
});

export interface ResumeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  run: RunSummary;
  /** The attempt the new one continues. */
  base: ExecutionRecordSummary;
  /** That attempt's metric facts: its last evaluation is the checkpoint. */
  facts: MetricFacts;
  /** A stopped run continues training; anything else resumes. */
  continueTraining?: boolean;
  /** The rerun that already redid this work, said before the commit. */
  rerunNote?: string | null;
  onSubmitted: (executionId: string) => void;
}

/** What the server said when it refused: its detail (sbatch's words), else the error. */
const schedulerMessage = (error: unknown): string => {
  if (error instanceof ApiError) {
    const detail = (error.body as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string" && detail) return detail;
  }
  return error instanceof Error ? error.message : String(error);
};

const nextAttemptId = (history: readonly { executionId: string }[]): string =>
  `e${String(history.length + 1).padStart(2, "0")}`;

export const ResumeDialog = ({
  open,
  onOpenChange,
  run,
  base,
  facts,
  continueTraining = false,
  rerunNote = null,
  onSubmitted,
}: ResumeDialogProps): JSX.Element => {
  const styles = useStyles();
  const [message, setMessage] = useState(false);
  const target = attemptTarget(base) ?? "local";
  // A scheduler is named as one ("Slurm"); the local runner is a target.
  const scheduler = /slurm/i.test(target) ? "Slurm" : /pbs|torque/i.test(target) ? "PBS" : null;
  const next = nextAttemptId(run.executionHistory);
  const checkpoint = facts.lastEvalStep ?? facts.lastStep;
  const limit = stepLimit(run.parameters);
  const host = attemptHost(base);
  const { jobId } = buildRunLabel(run.parameters);
  const submit = useMutation({
    mutationFn: () =>
      runsApi.createExecution(run.projectId, run.experimentId, run.id, {
        mode: ExecutionAttemptCreateRequest.mode.RESUME,
        basedOnExecutionId: base.executionId,
        target,
      }),
    onSuccess: (execution) => {
      onOpenChange(false);
      onSubmitted(execution.id);
    },
  });
  const verb = continueTraining ? "Continue training" : "Resume";
  const title =
    checkpoint !== null
      ? `${verb} from step ${formatStep(checkpoint)}?`
      : `${verb} ${base.executionId}?`;
  const failure = submit.error ? schedulerMessage(submit.error) : null;

  return (
    <Dialog
      open={open}
      modalType="alert"
      onOpenChange={(_, data) => {
        if (submit.isPending) return;
        if (!data.open) {
          submit.reset();
          setMessage(false);
        }
        onOpenChange(data.open);
      }}
    >
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <DialogTitle className={styles.title}>{title}</DialogTitle>
          <DialogContent className={styles.content}>
            <p className={styles.lead}>
              molab submits a new attempt for {runLabel(run)}
              {jobId ? ` (${jobId})` : ""}. Attempt {base.executionId} stays as it is.
            </p>
            <dl className={styles.facts}>
              <dt className={styles.term}>Checkpoint</dt>
              <dd className={styles.detail}>
                {checkpoint !== null
                  ? `step ${formatStep(checkpoint)}, the last ${facts.lastEvalStep !== null ? "evaluation" : "step"} of ${base.executionId}${host ? ` on ${host}` : ""}`
                  : `the latest checkpoint of ${base.executionId}`}
              </dd>
              <dt className={styles.term}>Submits</dt>
              <dd className={styles.detail}>
                attempt {next}: {continueTraining ? "continue training" : "resume training"} from
                that checkpoint{limit ? ` to step ${formatStep(limit.step)}` : ""} with the same
                parameters
              </dd>
              <dt className={styles.term}>{scheduler ? "Scheduler" : "Target"}</dt>
              <dd className={styles.detail}>
                {scheduler ?? target}, same resources as {base.executionId}
              </dd>
            </dl>
            {rerunNote ? (
              <p className={styles.note}>
                <InfoRegular aria-hidden className={styles.noteIcon} />
                <span>{rerunNote}</span>
              </p>
            ) : null}
            {submit.isPending ? (
              <p className={styles.submitting} role="status">
                <Spinner size="extra-tiny" />
                {scheduler ? `Submitting to ${scheduler}…` : `Submitting to ${target}…`}
              </p>
            ) : null}
            {failure ? (
              <div className={styles.failed} role="alert">
                <ErrorCircle16Filled aria-hidden color={tokens.colorStatusDangerForeground1} />
                <span className={styles.failedTitle}>Not submitted</span>
                <p className={styles.failedText}>
                  {scheduler
                    ? `${scheduler} did not accept the job`
                    : `${target} did not accept the attempt`}
                  . Nothing was submitted and {base.executionId} is unchanged.
                </p>
                {message ? <pre className={styles.message}>{failure}</pre> : null}
                <Link className={styles.link} onClick={() => setMessage((shown) => !shown)}>
                  {message ? "Hide scheduler message" : "Show scheduler message"}
                </Link>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <Button
              size="small"
              className={styles.button}
              disabled={submit.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              size="small"
              appearance="primary"
              className={styles.button}
              disabled={submit.isPending}
              onClick={() => submit.mutate()}
            >
              {submit.isPending ? "Submitting…" : failure ? "Try again" : `Submit attempt ${next}`}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
