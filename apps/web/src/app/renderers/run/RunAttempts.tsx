/**
 * Run Attempts: every attempt, newest first, with its start, end and mode,
 * and the action the run's state offers at the head (Continue training…,
 * Resume…, Cancel run…, Start run). An attempt's scheduler job (a Molq view)
 * is an action on its row; it opens in Files.
 */

import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { type JSX, useMemo } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { attemptStatus } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { type AttemptAction, AttemptRows, useAttemptFacts } from "./RunAttemptList";

const useStyles = makeStyles({
  root: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalM,
    maxWidth: "1120px",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXL,
    boxSizing: "border-box",
    minWidth: 0,
  },
  head: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  title: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  note: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground3 },
  action: { marginInlineStart: "auto" },
});

export interface RunAttemptsProps {
  run: RunSummary;
  /** Opens the Resume / Continue training dialog for the latest attempt. */
  onResume: () => void;
  onCancel: (attempt: ExecutionRecordSummary) => void;
  onStart: () => void;
  onOpenLog: (executionId: string) => void;
  /** An attempt's plugin actions (a Molq scheduler job), opened in Files. */
  actionsOf?: (attempt: ExecutionRecordSummary) => readonly AttemptAction[];
}

export const RunAttempts = ({
  run,
  onResume,
  onCancel,
  onStart,
  onOpenLog,
  actionsOf,
}: RunAttemptsProps): JSX.Element => {
  const styles = useStyles();
  const history = run.executionHistory;
  const newestFirst = useMemo(() => [...history].reverse(), [history]);
  const facts = useAttemptFacts(run, newestFirst);
  const latest = history.at(-1) ?? null;
  if (!latest)
    return (
      <div className={styles.root}>
        <EmptyState
          title="No attempts yet"
          action={
            <Button size="small" appearance="primary" onClick={onStart}>
              Start run
            </Button>
          }
        />
      </div>
    );
  const key = attemptStatus(latest);
  const action =
    key === "stopped" ? (
      <Button size="small" onClick={onResume}>
        Continue training…
      </Button>
    ) : key === "interrupted" || key === "failed" || key === "cancelled" ? (
      <Button size="small" onClick={onResume}>
        Resume…
      </Button>
    ) : key === "running" || key === "queued" ? (
      <Button size="small" onClick={() => onCancel(latest)}>
        Cancel run…
      </Button>
    ) : null;
  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <h2 className={styles.title}>
          {history.length} {history.length === 1 ? "attempt" : "attempts"}
        </h2>
        {history.length > 1 ? <span className={styles.note}>newest first</span> : null}
        <span className={styles.action}>{action}</span>
      </div>
      <AttemptRows
        run={run}
        attempts={newestFirst}
        facts={facts}
        detailed
        onOpenLog={onOpenLog}
        actionsOf={actionsOf}
      />
    </div>
  );
};
