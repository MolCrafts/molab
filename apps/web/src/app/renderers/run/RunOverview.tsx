/**
 * Run Overview (owner decision 2: operational, no charts, no hero number).
 * A readout strip — status, duration, started, ended, attempts, last heard,
 * steps per second — then one verdict: the stopped attempt's reason, a
 * running attempt's progress, a queued attempt's wait, or for a failed or
 * interrupted one its cause and the rerun that superseded it. The actions the
 * status offers follow (secondary buttons; a dialog holds the one primary),
 * then the attempts, newest first, and for a failure the log's last lines.
 */

import {
  Button,
  Link,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type JSX, useEffect, useMemo, useState } from "react";
import { runsApi } from "@/api";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { runFileTextQueryOptions } from "@/app/state/entityQueries";
import { attemptStatus, type StatusKey, statusMeaning } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunResolution, RunSummary } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatRelative, formatStep } from "@/lib/format";
import { AttemptRows, useAttemptFacts } from "./RunAttemptList";
import {
  causeSentence,
  errorMessage,
  metricFacts,
  type OverviewAction,
  type OverviewInput,
  overviewActions,
  progressSentence,
  queuedSentence,
  type Readout,
  readouts,
  supersededSentence,
} from "./runOps";
import { useAttemptMetrics } from "./useAttemptMetrics";

const useStyles = makeStyles({
  root: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalL,
    maxWidth: "1120px",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXL,
    boxSizing: "border-box",
    minWidth: 0,
  },
  strip: { display: "flex", flexWrap: "wrap", rowGap: tokens.spacingVerticalM, margin: 0 },
  cell: {
    display: "grid",
    alignContent: "start",
    gap: "2px",
    minWidth: "64px",
    paddingInline: tokens.spacingHorizontalL,
    ...shorthands.borderLeft(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    ":first-child": { paddingLeft: 0, borderLeftStyle: "none" },
  },
  label: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground2 },
  value: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    minHeight: "22px",
    margin: 0,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  sub: {
    minHeight: "16px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
    whiteSpace: "nowrap",
  },
  verdict: { margin: 0, maxWidth: "880px" },
  banner: {
    display: "grid",
    gap: tokens.spacingVerticalXS,
    margin: 0,
  },
  tinted: {
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalM,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorStatusWarningBackground1,
  },
  bannerHead: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  bannerWord: { fontWeight: tokens.fontWeightSemibold },
  bannerAttempt: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground3 },
  line: { margin: 0 },
  muted: { margin: 0, color: tokens.colorNeutralForeground2 },
  resolved: {
    display: "flex",
    fontSize: tokens.fontSizeBase200,
    alignItems: "baseline",
    gap: tokens.spacingHorizontalS,
    margin: 0,
    color: tokens.colorNeutralForeground2,
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  links: {
    marginInlineStart: tokens.spacingHorizontalS,
    display: "flex",
    gap: tokens.spacingHorizontalL,
  },
  small: { fontSize: tokens.fontSizeBase200 },
  message: {
    margin: 0,
    padding: tokens.spacingHorizontalM,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
  },
  section: { display: "grid", gap: tokens.spacingVerticalS, minWidth: 0 },
  sectionHead: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalS,
    margin: 0,
  },
  sectionTitle: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  sectionNote: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground3 },
  tail: {
    margin: 0,
    padding: tokens.spacingHorizontalM,
    overflowX: "auto",
    whiteSpace: "pre",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
  },
});

export interface RunOverviewProps {
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  /** Every run the page knows: the rerun that superseded this one is among them. */
  runs: readonly RunSummary[];
  onOpenTab: (tab: "metrics" | "files" | "attempts") => void;
  onOpenLog: (executionId: string) => void;
  onOpenRun: (runId: string) => void;
  onCancel: (attempt: ExecutionRecordSummary) => void;
  /** Open the Resume / Continue training dialog for the page's attempt. */
  onResume: () => void;
  onStart: () => void;
  /** Re-read the workspace after a change (resolve, undo). */
  onChanged: () => void;
}

/** A clock that ticks while the attempt is live, so "3 s ago" stays true. */
const useNow = (live: boolean): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [live]);
  return now;
};

const ReadoutStrip = ({ items, status }: { items: Readout[]; status: StatusKey }): JSX.Element => {
  const styles = useStyles();
  return (
    <dl className={styles.strip} aria-label="Run readouts">
      {items.map((item) => (
        <div key={item.key} className={styles.cell}>
          <dt className={styles.label}>{item.label}</dt>
          <dd className={styles.value}>
            {item.key === "status" ? <StatusIcon status={status} /> : null}
            {item.value}
          </dd>
          <dd className={styles.sub}>{item.sub}</dd>
        </div>
      ))}
    </dl>
  );
};

/** The last lines of the attempt's stdout and run logs: what a failure left. */
const LogTail = ({
  run,
  attempt,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
}): JSX.Element | null => {
  const styles = useStyles();
  const coords = [run.projectId, run.experimentId, run.id, attempt.executionId] as const;
  const stdout = useQuery({ ...runFileTextQueryOptions(...coords, "stdout.log"), retry: false });
  const runLog = useQuery({ ...runFileTextQueryOptions(...coords, "run.log"), retry: false });
  const lines = [stdout.data, runLog.data]
    .filter((text): text is string => Boolean(text))
    .flatMap((text) => text.replace(/\n+$/, "").split("\n").slice(-6));
  if (lines.length === 0) return null;
  const names = [stdout.data ? "stdout.log" : "", runLog.data ? "run.log" : ""].filter(Boolean);
  return (
    <section className={styles.section} aria-label="Log tail">
      <p className={styles.sectionHead}>
        <span className={styles.sectionTitle}>Log tail</span>
        <span className={styles.sectionNote}>{names.join(" and ")}, last lines</span>
      </p>
      <pre className={styles.tail}>{lines.join("\n")}</pre>
    </section>
  );
};

const resolvedBy = (resolution: RunResolution, now: number): string => {
  // Without sign-in every resolve is the person at this UI.
  const who =
    !resolution.resolvedBy || resolution.resolvedBy === "Molab UI" ? "you" : resolution.resolvedBy;
  return `Resolved by ${who}, ${formatRelative(resolution.resolvedAt, now)}`;
};

export const RunOverview = ({
  run: given,
  attempt,
  runs,
  onOpenTab,
  onOpenLog,
  onOpenRun,
  onCancel,
  onResume,
  onStart,
  onChanged,
}: RunOverviewProps): JSX.Element => {
  const styles = useStyles();
  // A resolve answers with the run; it shows at once, until the workspace's next read replaces it.
  const [answered, setAnswered] = useState<{
    of: RunSummary;
    value: Pick<RunSummary, "attention" | "resolution">;
  } | null>(null);
  const run = answered?.of === given ? { ...given, ...answered.value } : given;
  const key = attemptStatus(attempt);
  const live = key === "running" || key === "queued";
  const now = useNow(live);
  const metrics = useAttemptMetrics(run, attempt);
  const facts = useMemo(() => metricFacts(metrics.data?.records), [metrics.data]);
  const history = run.executionHistory;
  const newestFirst = useMemo(() => [...history].reverse(), [history]);
  const attemptFacts = useAttemptFacts(run, newestFirst);
  const [message, setMessage] = useState(false);

  const resolve = useMutation({
    mutationFn: (undo: boolean) =>
      undo
        ? runsApi.reopenRun(run.projectId, run.experimentId, run.id)
        : runsApi.resolveRun(run.projectId, run.experimentId, run.id),
    onSuccess: (response) => {
      setAnswered({
        of: given,
        value: { attention: response.attention ?? null, resolution: response.resolution ?? null },
      });
      onChanged();
    },
    onError: (error, undo) =>
      toast.error(
        undo ? "Could not reopen the run." : "Could not mark the run resolved.",
        error instanceof Error ? error.message : String(error),
      ),
  });

  if (!attempt) {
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
  }

  const input: OverviewInput = { run, attempt, facts, now };
  const rerun = run.supersededBy
    ? (runs.find((candidate) => candidate.id === run.supersededBy?.runId) ?? null)
    : null;
  const rawMessage = errorMessage(attempt);
  const actions = overviewActions(key, run, {
    metrics: (metrics.data?.records.length ?? 0) > 0,
    message: Boolean(rawMessage),
  });
  const attention = key === "failed" || key === "interrupted";
  const checkpoint = facts.lastEvalStep ?? facts.lastStep;
  const rerunLabel = run.supersededBy?.jobLabel || "";

  const button = (action: OverviewAction): JSX.Element | null => {
    switch (action) {
      case "continue":
        return (
          <Button size="small" key={action} onClick={onResume}>
            Continue training…
          </Button>
        );
      case "resume":
        return (
          <Button size="small" key={action} onClick={onResume}>
            {checkpoint !== null ? `Resume from step ${formatStep(checkpoint)}…` : "Resume…"}
          </Button>
        );
      case "cancel":
        return (
          <Button size="small" key={action} onClick={() => onCancel(attempt)}>
            Cancel run…
          </Button>
        );
      case "resolve":
        return (
          <Button
            size="small"
            key={action}
            disabled={resolve.isPending}
            onClick={() => resolve.mutate(false)}
          >
            Mark resolved
          </Button>
        );
      case "openLog":
        return (
          <Button size="small" key={action} onClick={() => onOpenLog(attempt.executionId)}>
            Open log
          </Button>
        );
      default:
        return null;
    }
  };
  const link = (action: OverviewAction): JSX.Element | null => {
    switch (action) {
      case "openRerun":
        return run.supersededBy ? (
          <Link
            key={action}
            className={styles.small}
            onClick={() => run.supersededBy && onOpenRun(run.supersededBy.runId)}
          >
            Open rerun{rerunLabel ? ` ${rerunLabel}` : ""}
          </Link>
        ) : null;
      case "schedulerMessage":
        return (
          <Link
            key={action}
            className={styles.small}
            aria-expanded={message}
            onClick={() => setMessage((shown) => !shown)}
          >
            {message ? "Hide scheduler message" : "Show scheduler message"}
          </Link>
        );
      case "openMetrics":
        return (
          <Link key={action} className={styles.small} onClick={() => onOpenTab("metrics")}>
            Open Metrics
          </Link>
        );
      default:
        return null;
    }
  };

  return (
    <div className={styles.root}>
      <ReadoutStrip items={readouts(input)} status={key} />

      {attention ? (
        <section
          aria-label={`${key === "failed" ? "Failed" : "Interrupted"}, attempt ${attempt.executionId}`}
          className={mergeClasses(styles.banner, key === "interrupted" && styles.tinted)}
        >
          <p className={styles.bannerHead}>
            <StatusIcon status={key} />
            <span className={styles.bannerWord}>{key === "failed" ? "Failed" : "Interrupted"}</span>
            <span className={styles.bannerAttempt}>attempt {attempt.executionId}</span>
          </p>
          <p className={styles.line}>{causeSentence(input)}</p>
          {run.supersededBy ? (
            <p className={styles.muted}>{supersededSentence(run.supersededBy, rerun, now)}</p>
          ) : null}
          {run.attention === "resolved" && run.resolution ? (
            <p className={styles.resolved}>
              {resolvedBy(run.resolution, now)}
              <Link
                className={styles.small}
                disabled={resolve.isPending}
                onClick={() => resolve.mutate(true)}
              >
                Undo
              </Link>
            </p>
          ) : null}
        </section>
      ) : (
        <p className={styles.verdict}>
          {key === "running"
            ? progressSentence(input)
            : key === "queued"
              ? queuedSentence(input)
              : (attempt.outcomeReason ?? statusMeaning(key))}
        </p>
      )}

      <div className={styles.actions}>
        {actions.map(button)}
        <span className={styles.links}>{actions.map(link)}</span>
      </div>
      {message && rawMessage ? <pre className={styles.message}>{rawMessage}</pre> : null}

      {key === "failed" ? <LogTail run={run} attempt={attempt} /> : null}

      <section className={styles.section} aria-label="Attempts">
        <p className={styles.sectionHead}>
          <span className={styles.sectionTitle}>Attempts</span>
          <span className={styles.sectionNote}>
            {history.length > 1 ? `${history.length} · newest first` : String(history.length)}
          </span>
        </p>
        <AttemptRows
          run={run}
          attempts={newestFirst}
          facts={attemptFacts}
          now={now}
          onOpenLog={onOpenLog}
        />
      </section>
    </div>
  );
};
