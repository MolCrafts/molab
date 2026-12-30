/** The picked attempt: why it ended, where it ran, its tasks and the end of its log. */

import {
  Body1,
  Button,
  MessageBar,
  MessageBarBody,
  makeStyles,
  mergeClasses,
  tokens,
} from "@fluentui/react-components";
import {
  CalendarClockRegular,
  CodeRegular,
  DesktopRegular,
  FlowRegular,
  FolderRegular,
  HeartPulseRegular,
  OpenRegular,
  ServerRegular,
} from "@fluentui/react-icons";
import { Fragment, type JSX, useMemo } from "react";
import {
  DetailPane,
  Fact,
  FactList,
  IconAction,
  Muted,
  PaneSection,
} from "@/app/components/entity/view";
import { journalRefetchInterval } from "@/app/state/entityQueries";
import { useExecutionLog } from "@/app/state/executionLog";
import { attemptStatus, type StatusKey } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { StatusBadge, StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDateTime, formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { attemptNotice, attemptTasks } from "./attemptsModel";
import { logTail } from "./logTail";
import { attemptHost, heartbeatAt } from "./runOps";
import { taskRows } from "./runTasks";
import { percentText, taskProgress } from "./taskProgress";
import { useAttemptJournals } from "./useAttemptJournals";
import { useAttemptMetrics } from "./useAttemptMetrics";

const LOG_LINES = 12;
const COLUMNS = `${ui.measure.narrow} ${ui.measure.field} minmax(0, 1fr)`;

const useStyles = makeStyles({
  notice: { gridColumn: "1 / -1", marginBottom: tokens.spacingVerticalM },
  task: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalMNudge,
    minHeight: ui.row.small,
  },
  name: {
    flexGrow: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  quiet: { color: tokens.colorNeutralForeground3 },
  number: { whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
  log: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    columnGap: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  line: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "pre" },
});

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** "3.12.12" of "3.12.12 (main, …) [Clang …]". */
const pythonOf = (attempt: ExecutionRecordSummary): string | null =>
  text(attempt.environment.python)?.split(" ")[0] ?? null;

/** The end of what the attempt printed; molab's own log when it printed nothing. */
const LogLines = ({
  run,
  attempt,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
}): JSX.Element => {
  const styles = useStyles();
  const coords = [run.projectId, run.experimentId, run.id, attempt.executionId] as const;
  const live = journalRefetchInterval(attempt.status) !== false;
  const stdout = useExecutionLog(...coords, "stdout", { live });
  const runLog = useExecutionLog(...coords, "run", { live });
  const shown = [stdout.data?.text, runLog.data?.text].find((item) => item?.trim());
  if (!shown) return <Muted>{stdout.isPending ? "Reading the log…" : "Nothing was logged."}</Muted>;
  return (
    <div className={styles.log}>
      {logTail(shown, LOG_LINES).map(({ number, clock, text: line }) => (
        <Fragment key={number}>
          <span className={styles.quiet}>{clock}</span>
          <span className={styles.line} title={line}>
            {line}
          </span>
        </Fragment>
      ))}
    </div>
  );
};

export interface AttemptPaneProps {
  run: RunSummary;
  attempt: ExecutionRecordSummary;
  now: number;
  /** Open another tab of the run on this attempt. */
  onOpenTab: (tab: string) => void;
  onOpenLog: () => void;
  onClose: () => void;
}

export const AttemptPane = ({
  run,
  attempt,
  now,
  onOpenTab,
  onOpenLog,
  onClose,
}: AttemptPaneProps): JSX.Element => {
  const styles = useStyles();
  const status = attemptStatus(attempt);
  const { graphs } = useAttemptJournals(run, attempt);
  const metrics = useAttemptMetrics(run, attempt);
  const progress = useMemo(() => taskProgress(metrics.data?.records), [metrics.data]);
  const rows = taskRows(attempt.executionId, graphs, progress, now);
  const open = attemptTasks(graphs.get(attempt.executionId))?.open ?? null;
  const notice = attemptNotice(attempt, run.executionHistory, open);
  // The journal of an attempt that broke still says "running" for its open task.
  const taskStatus = (key: StatusKey): StatusKey =>
    key === "running" && attempt.finishedAt ? status : key;

  return (
    <DetailPane
      title={attempt.executionId}
      aside={<StatusBadge of={attempt} />}
      columns={COLUMNS}
      onClose={onClose}
      actions={
        <>
          {attempt.executor.backend === "molq" && (
            <Button
              size="small"
              appearance="subtle"
              icon={<ServerRegular />}
              onClick={() => onOpenTab("molq")}
            >
              Scheduler job
            </Button>
          )}
          <Button
            size="small"
            appearance="subtle"
            icon={<FlowRegular />}
            onClick={() => onOpenTab("workflow")}
          >
            Workflow
          </Button>
          <Button
            size="small"
            appearance="subtle"
            icon={<FolderRegular />}
            onClick={() => onOpenTab("files")}
          >
            Files
          </Button>
        </>
      }
    >
      {notice && (
        <MessageBar className={styles.notice} intent={status === "failed" ? "error" : "warning"}>
          <MessageBarBody>{notice}</MessageBarBody>
        </MessageBar>
      )}
      <FactList>
        <Fact icon={CalendarClockRegular} label="Started">
          {attempt.startedAt && `Started ${formatDateTime(attempt.startedAt)}`}
        </Fact>
        <Fact icon={HeartPulseRegular} label="Last sign of life">
          {heartbeatAt(attempt) && `Last seen ${formatDateTime(heartbeatAt(attempt))}`}
        </Fact>
        <Fact icon={DesktopRegular} label="Host">
          {attemptHost(attempt)}
        </Fact>
        <Fact icon={CodeRegular} label="Python">
          {pythonOf(attempt) && `Python ${pythonOf(attempt)}`}
        </Fact>
      </FactList>
      <PaneSection title="Tasks">
        {rows.length === 0 && <Muted>No task has started.</Muted>}
        {rows.map((row) => {
          const part = progress.get(row.id);
          const waiting = row.status === "none";
          const finished = row.status === "succeeded";
          return (
            <div key={row.id} className={styles.task}>
              <StatusIcon status={taskStatus(row.status)} />
              <Body1 className={mergeClasses(styles.name, waiting && styles.quiet)}>
                {row.label}
              </Body1>
              {row.from && <Muted>from {row.from}</Muted>}
              <Body1 className={styles.number}>
                {part && !finished ? percentText(part.fraction) : formatDuration(row.seconds)}
              </Body1>
            </div>
          );
        })}
      </PaneSection>
      <PaneSection
        title="Log"
        controls={<IconAction label="Open log" icon={OpenRegular} onClick={onOpenLog} />}
      >
        <LogLines run={run} attempt={attempt} />
      </PaneSection>
    </DetailPane>
  );
};
