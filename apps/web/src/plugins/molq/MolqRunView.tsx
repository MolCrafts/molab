/**
 * Molq: the scheduler job behind one attempt. Why it waits, when it started
 * and ended and why, what it asked for, and what it printed, while it runs.
 */

import {
  Body1,
  makeStyles,
  Subtitle2,
  Tab,
  TabList,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowSyncRegular,
  CheckmarkRegular,
  CopyRegular,
  DataUsageRegular,
  ErrorCircleRegular,
  type FluentIcon,
  HourglassRegular,
  PersonAccountsRegular,
  PlayCircleRegular,
  PlayRegular,
  SendRegular,
  ServerRegular,
  StackRegular,
  TimerRegular,
} from "@fluentui/react-icons";
import type { RunViewProps } from "@molcrafts/molab-plugin";
import { useAttemptText } from "@molcrafts/molab-plugin";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useContext, useMemo, useState } from "react";
import { workspaceApi } from "@/api";
import type { ExecutionJobResponse } from "@/api/generated/models/ExecutionJobResponse";
import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import {
  Fact,
  FactList,
  IconAction,
  Muted,
  PaneSection,
  View,
  ViewBar,
  WorkFrame,
} from "@/app/components/entity/view";
import { DownloadAction } from "@/app/components/file/DownloadAction";
import { NumberedText, textLines } from "@/app/components/file/NumberedText";
import { recordedJob } from "@/app/runs/jobOptions";
import { attemptStatus, isActiveStatus } from "@/app/status/vocabulary";
import { AttemptControl, CompactRun } from "@/components/run/RunOutputView";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { copyText } from "@/lib/copyText";
import { formatDateTime, formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import {
  askedFor,
  executorText,
  isMolqExecutor,
  jobFiles,
  jobId,
  jobPlace,
  jobTimes,
  jobWords,
  secondsBetween,
} from "./job";
import { molqExecutionQueryOptions, molqJobQueryOptions } from "./queries";

const useStyles = makeStyles({
  job: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalS, minWidth: 0 },
  side: {
    display: "grid",
    rowGap: tokens.spacingVerticalXXL,
    paddingInline: tokens.spacingHorizontalS,
  },
  steps: { display: "grid", rowGap: tokens.spacingVerticalS, margin: 0 },
  step: {
    display: "grid",
    gridTemplateColumns: `${ui.glyph.large} minmax(0, 1fr) auto`,
    columnGap: tokens.spacingHorizontalMNudge,
    alignItems: "center",
  },
  stepIcon: { fontSize: ui.glyph.large, color: tokens.colorNeutralForeground3 },
  time: { margin: 0, fontVariantNumeric: "tabular-nums" },
  tabs: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    flexShrink: 0,
    minHeight: ui.row.touch,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalL,
  },
  grow: { flexGrow: 1 },
  notice: {
    flexShrink: 0,
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalS,
  },
  empty: {
    display: "grid",
    flexGrow: 1,
    placeContent: "center",
    justifyItems: "center",
    rowGap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalXXL,
    textAlign: "center",
  },
  quiet: { color: tokens.colorNeutralForeground3 },
});

/** What tasks print through molab, beside the scheduler's files; not every attempt has one. */
const TASK_OUTPUT = "stdout.log";

const TimelineStep = ({
  icon: Icon,
  label,
  at,
}: {
  icon: FluentIcon;
  label: string;
  at: string | null | undefined;
}): JSX.Element | null => {
  const styles = useStyles();
  if (!at) return null;
  return (
    <div className={styles.step}>
      <Icon aria-hidden className={styles.stepIcon} />
      <dt>
        <Body1>{label}</Body1>
      </dt>
      <dd className={styles.time}>
        <Tooltip content={new Date(at).toLocaleString()} relationship="description">
          <Body1>{formatDateTime(at)}</Body1>
        </Tooltip>
      </dd>
    </div>
  );
};

const JobText = ({ path, dir }: { path: string; dir: string | null }): JSX.Element => {
  const styles = useStyles();
  const text = useAttemptText(path);
  const lines = text.data === undefined ? null : textLines(text.data).length;
  return (
    <>
      <span className={styles.grow} />
      {lines !== null && <Muted>{`${lines} ${lines === 1 ? "line" : "lines"}`}</Muted>}
      <IconAction
        label="Copy text"
        icon={CopyRegular}
        disabled={!text.data}
        onClick={() => copyText(text.data ?? "", "text")}
      />
      <DownloadAction
        label="Download"
        href={dir ? workspaceApi.downloadUrl(`${dir}/${path}`) : null}
      />
    </>
  );
};

const JobTextBody = ({ path }: { path: string }): JSX.Element => {
  const styles = useStyles();
  const text = useAttemptText(path);
  if (text.loading) return <WorkbenchOperationState kind="loading" title={`Reading ${path}`} />;
  if (text.error) return <ErrorBar sentence={`Could not read ${path}.`} detail={text.error} />;
  if (!text.data)
    return (
      <div className={styles.empty}>
        <Body1 className={styles.quiet}>Nothing was printed here.</Body1>
      </div>
    );
  return <NumberedText text={text.data} />;
};

const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

/** How long it waited and ran, its reason, and what it asked for. */
const JobFacts = ({
  record,
  job,
  executor,
}: {
  record: ExecutionResponse;
  job: ExecutionJobResponse | undefined;
  executor: Record<string, string>;
}): JSX.Element => {
  const asked = recordedJob(record.executor);
  const times = jobTimes(record, job);
  const now = isActiveStatus(record.status) ? new Date().toISOString() : null;
  const waited = secondsBetween(times.submitted, times.started ?? times.ended ?? now);
  const ran = secondsBetween(times.started, times.ended ?? now);
  const limit = text(asked?.time);
  const queue = [job?.partition ?? text(asked?.partition), job?.qos ?? text(asked?.qos)];
  const ended = job?.failureReason ?? null;
  return (
    <FactList>
      <Fact icon={ErrorCircleRegular} label="Why it ended">
        {ended && jobWords(ended)}
      </Fact>
      <Fact icon={HourglassRegular} label="Why it waits">
        {times.started || times.ended ? null : job?.reason}
      </Fact>
      <Fact icon={TimerRegular} label="Time in the queue">
        {waited === null ? null : `Waited ${formatDuration(waited)}`}
      </Fact>
      <Fact icon={PlayCircleRegular} label="Time running">
        {ran === null
          ? limit && `Limit ${limit}`
          : `Ran ${formatDuration(ran)}${limit ? ` of ${limit}` : ""}`}
      </Fact>
      <Fact icon={DataUsageRegular} label="Asked for">
        {askedFor(asked)}
      </Fact>
      <Fact icon={StackRegular} label="Partition and QoS">
        {queue.filter(Boolean).join(", ")}
      </Fact>
      <Fact icon={PersonAccountsRegular} label="Account">
        {job?.account ?? text(asked?.account)}
      </Fact>
      <Fact icon={ServerRegular} label="Scheduler">
        {executor.scheduler}
      </Fact>
    </FactList>
  );
};

/** Why there is no job to show: none was asked for, it is being sent, or it was refused. */
const NoJob = ({
  record,
  executor,
}: {
  record: ExecutionResponse;
  executor: Record<string, string>;
}): JSX.Element => {
  const styles = useStyles();
  const place = jobPlace(executor) ?? "the scheduler";
  const [title, why] = !isMolqExecutor(executor)
    ? ["No job for this attempt", `${record.id} runs on this computer, not through a scheduler.`]
    : isActiveStatus(record.status)
      ? executor.submission_outcome === "unknown"
        ? [
            "Submission not confirmed",
            `The connection to ${place} dropped as it took the job. molab keeps asking and never submits it twice.`,
          ]
        : [`Submitting to ${place}`, "Its files are being copied there."]
      : ["Not submitted", text(record.error?.message) ?? `${place} did not take the job.`];
  return (
    <div className={styles.empty}>
      <ServerRegular aria-hidden className={styles.quiet} fontSize={ui.icon.large} />
      <Subtitle2>{title}</Subtitle2>
      <Body1 className={styles.quiet}>{why}</Body1>
    </div>
  );
};

/** What the job printed, a tab per stream; before it printed anything, that it waits. */
const JobOutput = ({
  dir,
  parts,
  live,
}: {
  dir: string | null;
  parts: ReturnType<typeof jobFiles>;
  live: boolean;
}): JSX.Element => {
  const styles = useStyles();
  const [picked, setPicked] = useState<string | null>(null);
  const task = useAttemptText(TASK_OUTPUT);
  const tabs = [
    { path: task.data ? TASK_OUTPUT : undefined, label: "Task output" },
    { path: parts.output, label: "Job output" },
    { path: parts.errors, label: "Errors" },
    { path: parts.launch, label: "Launch" },
  ].flatMap(({ path, label }) => (path ? [{ path, label }] : []));
  const shown = tabs.find((tab) => tab.label === picked) ?? tabs[0];
  if (!shown)
    return (
      <div className={styles.empty}>
        <Body1 className={styles.quiet}>
          {live ? "Output appears here once the job starts." : "No output of this job was kept."}
        </Body1>
      </div>
    );
  return (
    <>
      <div className={styles.tabs}>
        <TabList
          size="small"
          selectedValue={shown.label}
          onTabSelect={(_, { value }) => setPicked(String(value))}
        >
          {tabs.map((tab) => (
            <Tab key={tab.label} value={tab.label}>
              {tab.label}
            </Tab>
          ))}
        </TabList>
        <JobText path={shown.path} dir={dir} />
      </div>
      <JobTextBody path={shown.path} />
    </>
  );
};

export const MolqRunView = ({ attempt, files }: RunViewProps): JSX.Element => {
  const styles = useStyles();
  const picker = useContext(AttemptControl);
  const compact = useContext(CompactRun);
  const record = useQuery(molqExecutionQueryOptions(attempt));
  const executor = useMemo(() => executorText(record.data), [record.data]);
  const id = jobId(executor);
  const parts = useMemo(() => jobFiles(files, id), [files, id]);
  const job = useQuery({
    ...molqJobQueryOptions(attempt, record.data?.status),
    enabled: isMolqExecutor(executor),
  });

  // Without an id the scheduler has no job yet, or never took one.
  const missing = record.data && (!isMolqExecutor(executor) || !id) ? record.data : null;
  if (record.isPending || record.error || missing)
    return (
      <WorkFrame stacked={compact} bar={<ViewBar>{picker}</ViewBar>}>
        {record.isPending ? (
          <WorkbenchOperationState kind="loading" title="Reading the job" />
        ) : record.error ? (
          <ErrorBar sentence="Could not read the attempt's record." detail={record.error.message} />
        ) : (
          <NoJob record={record.data} executor={executor} />
        )}
      </WorkFrame>
    );

  const { data } = record;
  const place = jobPlace(executor);
  const times = jobTimes(data, job.data);
  const live = isActiveStatus(data.status);
  return (
    <WorkFrame
      stacked={compact}
      bar={
        <ViewBar
          end={
            <>
              {id && (
                <IconAction
                  label="Copy job id"
                  icon={CopyRegular}
                  onClick={() => copyText(id, "job id")}
                />
              )}
              <IconAction
                label="Refresh"
                icon={ArrowSyncRegular}
                disabled={record.isFetching || job.isFetching}
                onClick={() => {
                  void record.refetch();
                  void job.refetch();
                }}
              />
            </>
          }
        >
          {picker}
          <span className={styles.job}>
            <StatusIcon status={attemptStatus(data)} />
            <Tooltip content={id ?? "No job id was recorded"} relationship="description">
              <Body1>{id ? `Job ${id.slice(0, 8)}` : "Job"}</Body1>
            </Tooltip>
            {place && <Muted>on {place}</Muted>}
          </span>
        </ViewBar>
      }
      left={
        <div className={styles.side}>
          <PaneSection title="Timeline">
            <dl className={styles.steps}>
              <TimelineStep icon={SendRegular} label="Submitted" at={times.submitted} />
              <TimelineStep icon={HourglassRegular} label="Expected to start" at={times.expected} />
              <TimelineStep icon={PlayRegular} label="Started" at={times.started} />
              <TimelineStep icon={CheckmarkRegular} label="Ended" at={times.ended} />
            </dl>
          </PaneSection>
          <PaneSection title="Job">
            <JobFacts record={data} job={job.data} executor={executor} />
          </PaneSection>
        </div>
      }
    >
      <View>
        {job.data?.error && (
          <div className={styles.notice}>
            <ErrorBar
              sentence={`Could not ask ${place ?? "the scheduler"} about this job.`}
              detail={job.data.error}
            />
          </div>
        )}
        <JobOutput dir={attempt.dir} parts={parts} live={live} />
      </View>
    </WorkFrame>
  );
};
