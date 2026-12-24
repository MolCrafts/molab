/**
 * Molq: the scheduler job behind one attempt. When it was submitted, started
 * and finished, where it ran, and what the task and the scheduler printed.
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
  type FluentIcon,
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
import { AttemptControl, CompactRun } from "@/components/run/RunOutputView";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { copyText } from "@/lib/copyText";
import { formatDateTime, formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import {
  executorText,
  isMolqExecutor,
  jobFiles,
  jobId,
  jobPlace,
  jobSeconds,
  waitedSeconds,
} from "./job";
import { molqExecutionQueryOptions } from "./queries";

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

/** The task's own output, which molab writes beside the scheduler's files. */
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

export const MolqRunView = ({ attempt, files }: RunViewProps): JSX.Element => {
  const styles = useStyles();
  const picker = useContext(AttemptControl);
  const compact = useContext(CompactRun);
  const record = useQuery(molqExecutionQueryOptions(attempt));
  const executor = useMemo(() => executorText(record.data), [record.data]);
  const id = jobId(executor);
  const parts = useMemo(() => jobFiles(files, id), [files, id]);
  const [picked, setPicked] = useState(TASK_OUTPUT);

  if (record.isPending || record.error || !isMolqExecutor(executor))
    return (
      <WorkFrame stacked={compact} bar={<ViewBar>{picker}</ViewBar>}>
        {record.isPending ? (
          <WorkbenchOperationState kind="loading" title="Reading the job" />
        ) : record.error ? (
          <ErrorBar sentence="Could not read the attempt's record." detail={record.error.message} />
        ) : (
          <div className={styles.empty}>
            <ServerRegular aria-hidden className={styles.quiet} fontSize={ui.icon.large} />
            <Subtitle2>No job for this attempt</Subtitle2>
            <Body1 className={styles.quiet}>
              {attempt.executionId} runs on this computer, not through a scheduler.
            </Body1>
          </div>
        )}
      </WorkFrame>
    );

  const { data } = record;
  const place = jobPlace(executor);
  const [waited, ran] = [waitedSeconds(data), jobSeconds(data)];
  const tabs = [
    { path: TASK_OUTPUT, label: "Task output" },
    { path: parts.output, label: "Job output" },
    { path: parts.errors, label: "Errors" },
    { path: parts.launch, label: "Launch" },
  ].flatMap(({ path, label }) => (path ? [{ path, label }] : []));
  const shown = tabs.some((tab) => tab.path === picked) ? picked : TASK_OUTPUT;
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
                disabled={record.isFetching}
                onClick={() => void record.refetch()}
              />
            </>
          }
        >
          {picker}
          <span className={styles.job}>
            <StatusIcon status={data.status} />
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
              <TimelineStep icon={SendRegular} label="Submitted" at={data.createdAt} />
              <TimelineStep icon={PlayRegular} label="Started" at={data.startedAt} />
              <TimelineStep icon={CheckmarkRegular} label="Finished" at={data.finishedAt} />
            </dl>
          </PaneSection>
          <PaneSection title="Submission">
            <FactList>
              <Fact icon={ServerRegular} label="Cluster">
                {place}
              </Fact>
              <Fact icon={StackRegular} label="Scheduler">
                {executor.scheduler}
              </Fact>
              <Fact icon={TimerRegular} label="Waited in the queue">
                {waited === null ? null : `Waited ${formatDuration(waited)}`}
              </Fact>
              <Fact icon={PlayCircleRegular} label="Time running">
                {ran === null ? null : `Ran ${formatDuration(ran)}`}
              </Fact>
            </FactList>
          </PaneSection>
        </div>
      }
    >
      <View>
        <div className={styles.tabs}>
          <TabList
            size="small"
            selectedValue={shown}
            onTabSelect={(_, { value }) => setPicked(String(value))}
          >
            {tabs.map((tab) => (
              <Tab key={tab.path} value={tab.path}>
                {tab.label}
              </Tab>
            ))}
          </TabList>
          <JobText path={shown} dir={attempt.dir} />
        </div>
        <JobTextBody path={shown} />
      </View>
    </WorkFrame>
  );
};
