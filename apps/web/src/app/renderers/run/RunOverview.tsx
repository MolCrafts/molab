/**
 * Run · Overview of one attempt: its tasks as one whole (donut, counts, times),
 * why it needs a person if it does, then the tasks, the attempts and the end
 * of the log.
 */

import { Body1, Button, Link, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { CheckmarkRegular, OpenRegular } from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import {
  AttentionLine,
  type BandFact,
  BarGroup,
  countsOf,
  IconAction,
  Muted,
  StatusBand,
  ViewScroll,
  ViewSection,
} from "@/app/components/entity/view";
import { resolvedByLine, useResolveRuns } from "@/app/runs/useResolveRuns";
import { journalRefetchInterval } from "@/app/state/entityQueries";
import { useExecutionLog } from "@/app/state/executionLog";
import { attemptStatus, statusMeaning } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { logTail } from "./logTail";
import {
  attemptHost,
  attemptOrigin,
  causeSentence,
  metricFacts,
  rerunJobLabel,
  supersededSentence,
} from "./runOps";
import { attemptSeconds } from "./runStory";
import { reusedSeconds, type TaskRow, taskRows } from "./runTasks";
import { percentText, taskProgress } from "./taskProgress";
import { useAttemptJournals, useNow } from "./useAttemptJournals";
import { useAttemptMetrics } from "./useAttemptMetrics";

const LOG_LINES = 8;

const useStyles = makeStyles({
  columns: {
    display: "grid",
    gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${ui.measure.sidebar}), 1fr))`,
    alignItems: "start",
  },
  row: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalMNudge,
    minHeight: ui.row.regular,
    minWidth: 0,
  },
  part: { paddingInlineStart: ui.glyph.large },
  name: {
    flexGrow: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  waiting: { color: tokens.colorNeutralForeground3 },
  number: {
    minWidth: ui.column.short,
    textAlign: "end",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  log: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    margin: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  // Without an instant on any line the column takes no room.
  clock: { color: tokens.colorNeutralForeground3, marginInlineEnd: tokens.spacingHorizontalS },
  logText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "pre" },
});

export interface RunOverviewProps {
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  /** Every run the page knows: the rerun that superseded this one is among them. */
  runs: readonly RunSummary[];
  onOpenAttempt: (executionId: string) => void;
  onOpenAttempts: () => void;
  onOpenLog: (executionId: string) => void;
  onOpenRun: (runId: string) => void;
  onStart: () => void;
  /** Re-read the workspace after a change (resolve, undo). */
  onChanged: () => void;
}

/** Why a failed, interrupted or stopped attempt ended, and what became of it. */
const Attention = ({
  run,
  attempt,
  runs,
  now,
  onOpenRun,
  onChanged,
}: Pick<RunOverviewProps, "run" | "runs" | "onOpenRun" | "onChanged"> & {
  attempt: ExecutionRecordSummary;
  now: number;
}): JSX.Element | null => {
  const metrics = useAttemptMetrics(run, attempt);
  const resolve = useResolveRuns(onChanged);
  const status = attemptStatus(attempt);
  const broken = status === "failed" || status === "interrupted";
  if (!broken && status !== "stopped") return null;
  const resolved = run.attention === "resolved";
  const { supersededBy } = run;
  const rerun = supersededBy ? runs.find((item) => item.id === supersededBy.runId) : undefined;
  return (
    <ViewSection title={resolved ? "Resolved" : "Needs attention"}>
      <AttentionLine
        status={status}
        what={
          broken
            ? causeSentence(attempt, metricFacts(metrics.data?.records))
            : (attempt.outcomeReason ?? statusMeaning(status))
        }
        where={resolved && run.resolution ? resolvedByLine(run.resolution, now) : undefined}
        action={
          resolved ? (
            <Link
              as="button"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ runs: [run], undo: true })}
            >
              Undo
            </Link>
          ) : (
            broken && (
              <IconAction
                label="Mark resolved"
                icon={CheckmarkRegular}
                disabled={resolve.isPending}
                onClick={() => resolve.mutate({ runs: [run] })}
              />
            )
          )
        }
      />
      {supersededBy && (
        <BarGroup>
          <Muted>{supersededSentence(supersededBy, rerun ?? null, now)}</Muted>
          <Link as="button" onClick={() => onOpenRun(supersededBy.runId)}>
            Open rerun {rerunJobLabel(supersededBy)}
          </Link>
        </BarGroup>
      )}
    </ViewSection>
  );
};

const Tasks = ({ rows }: { rows: readonly TaskRow[] }): JSX.Element => {
  const styles = useStyles();
  return (
    <ViewSection title="Tasks">
      {rows.map((row) => (
        <div key={row.id}>
          <div className={styles.row}>
            <StatusIcon status={row.status} />
            <Body1 className={mergeClasses(styles.name, row.status === "none" && styles.waiting)}>
              {row.label}
            </Body1>
            {row.from && <Muted>from {row.from}</Muted>}
            {row.progress && row.progress.parts.length === 0 && (
              <Body1 className={styles.number}>{percentText(row.progress.fraction)}</Body1>
            )}
            <Body1 className={styles.number}>{formatDuration(row.seconds)}</Body1>
          </div>
          {row.progress?.parts.map((part) => (
            <div key={part.label} className={mergeClasses(styles.row, styles.part)}>
              <StatusIcon status={part.fraction < 1 ? "running" : "succeeded"} />
              <Body1 className={styles.name}>{part.label}</Body1>
              <Body1 className={styles.number}>{percentText(part.fraction)}</Body1>
            </div>
          ))}
        </div>
      ))}
    </ViewSection>
  );
};

const Attempts = ({
  history,
  now,
  onOpenAttempt,
  onOpenAttempts,
}: {
  history: readonly ExecutionRecordSummary[];
  now: number;
  onOpenAttempt: (executionId: string) => void;
  onOpenAttempts: () => void;
}): JSX.Element => {
  const styles = useStyles();
  const shown = [...history].reverse().slice(0, ui.list.short);
  return (
    <ViewSection
      title="Attempts"
      controls={
        history.length > shown.length && (
          <Link as="button" onClick={onOpenAttempts}>
            All {history.length}
          </Link>
        )
      }
    >
      {shown.map((item) => (
        <div key={item.executionId} className={styles.row}>
          <StatusIcon status={attemptStatus(item)} />
          <Link as="button" onClick={() => onOpenAttempt(item.executionId)}>
            {item.executionId}
          </Link>
          <Muted className={styles.name}>
            {item.basedOnExecutionId ? attemptOrigin(item) : ""}
          </Muted>
          <Body1 className={styles.number}>
            {item.startedAt ? formatDuration(attemptSeconds(item, now)) : ""}
          </Body1>
        </div>
      ))}
    </ViewSection>
  );
};

/** The end of the log that says most: a failure's stderr, else stdout, else the run log. */
const Log = ({
  run,
  attempt,
  onOpenLog,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
  onOpenLog: (executionId: string) => void;
}): JSX.Element | null => {
  const styles = useStyles();
  const failed = attemptStatus(attempt) === "failed";
  const coords = [run.projectId, run.experimentId, run.id, attempt.executionId] as const;
  const live = journalRefetchInterval(attempt.status) !== false;
  const stderr = useExecutionLog(...coords, "stderr", { live, enabled: failed });
  const stdout = useExecutionLog(...coords, "stdout", { live });
  const runLog = useExecutionLog(...coords, "run", { live });
  const text = [failed ? stderr.data?.text : "", stdout.data?.text, runLog.data?.text].find(
    (item) => item?.trim(),
  );
  if (!text) return null;
  return (
    <ViewSection
      title="Log"
      controls={
        <IconAction
          label="Open log"
          icon={OpenRegular}
          onClick={() => onOpenLog(attempt.executionId)}
        />
      }
    >
      <div className={styles.log}>
        {logTail(text, LOG_LINES).map((line) => (
          <LogRow key={line.number} clock={line.clock} text={line.text} />
        ))}
      </div>
    </ViewSection>
  );
};

const LogRow = ({ clock, text }: { clock: string; text: string }): JSX.Element => {
  const styles = useStyles();
  return (
    <>
      {clock ? <span className={styles.clock}>{clock}</span> : <span />}
      <span className={styles.logText} title={text}>
        {text}
      </span>
    </>
  );
};

const factsOf = (
  run: RunSummary,
  attempt: ExecutionRecordSummary,
  reused: number | null,
  now: number,
): BandFact[] => {
  const host = attemptHost(attempt);
  return [
    ...(attempt.startedAt
      ? [{ label: "Elapsed", value: formatDuration(attemptSeconds(attempt, now)) }]
      : []),
    ...(reused !== null ? [{ label: "Reused", value: formatDuration(reused) }] : []),
    { label: "Attempt", value: run.executionHistory.indexOf(attempt) + 1 },
    ...(host ? [{ label: "Host", value: host }] : []),
  ];
};

export const RunOverview = ({
  run,
  attempt,
  runs,
  onOpenAttempt,
  onOpenAttempts,
  onOpenLog,
  onOpenRun,
  onStart,
  onChanged,
}: RunOverviewProps): JSX.Element => {
  const styles = useStyles();
  const status = attemptStatus(attempt);
  const now = useNow(status === "running" || status === "queued");
  const { graphs } = useAttemptJournals(run, attempt);
  const metrics = useAttemptMetrics(run, attempt);
  const progress = useMemo(() => taskProgress(metrics.data?.records), [metrics.data]);

  if (!attempt)
    return (
      <EmptyState
        title="No attempts yet"
        action={
          <Button size="small" appearance="primary" onClick={onStart}>
            Start run
          </Button>
        }
      />
    );

  const rows = taskRows(attempt.executionId, graphs, progress, now);
  const done = rows.filter((row) => row.status === "succeeded").length;
  return (
    <ViewScroll>
      <StatusBand
        counts={countsOf(rows.map((row) => row.status))}
        total={String(done === rows.length ? done : `${done}/${rows.length}`)}
        facts={factsOf(run, attempt, reusedSeconds(rows), now)}
      />
      <Attention
        run={run}
        attempt={attempt}
        runs={runs}
        now={now}
        onOpenRun={onOpenRun}
        onChanged={onChanged}
      />
      <div className={styles.columns}>
        {rows.length > 0 && <Tasks rows={rows} />}
        <div>
          <Attempts
            history={run.executionHistory}
            now={now}
            onOpenAttempt={onOpenAttempt}
            onOpenAttempts={onOpenAttempts}
          />
          <Log run={run} attempt={attempt} onOpenLog={onOpenLog} />
        </div>
      </div>
    </ViewScroll>
  );
};
