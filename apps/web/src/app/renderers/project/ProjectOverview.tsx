/**
 * Project · Overview (frames 211:6742, 220:6192): the project's name and its
 * Goal; five readouts (Now · Runs · By status · Last activity · Wall time);
 * In flight when anything runs; Needs attention (the open set, superseded runs
 * grouped with their rerun, bulk resolve); and the Timeline, one lane per run
 * grouped by experiment. A project with no experiment says how to create one.
 */
import {
  Button,
  Link,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { AddRegular, ChevronRight12Regular, TargetRegular } from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import { useRunSeries } from "@/app/renderers/experiment/useRunSeries";
import { NeedsAttention } from "@/app/renderers/project/NeedsAttention";
import {
  type AttentionItem,
  attentionItemsOf,
  inFlightOf,
  inFlightProgress,
  type OverviewExperiment,
  readoutsOf,
  timelineOf,
} from "@/app/renderers/project/overviewModel";
import { ProjectTimeline } from "@/app/renderers/project/ProjectTimeline";
import { useInFlightFacts } from "@/app/renderers/project/useInFlightFacts";
import { runSummaryFromRow } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { statusWord } from "@/app/status/vocabulary";
import { CommandBlock } from "@/components/CommandBlock";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration, formatRelative } from "@/lib/format";

const useStyles = makeStyles({
  page: {
    display: "grid",
    alignContent: "start",
    rowGap: tokens.spacingVerticalXXL,
    minWidth: 0,
    maxWidth: "70rem",
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  header: { display: "grid", rowGap: tokens.spacingVerticalXS },
  title: {
    margin: 0,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  goal: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalSNudge,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  goalWord: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  readouts: {
    display: "flex",
    flexWrap: "wrap",
    rowGap: tokens.spacingVerticalM,
    margin: 0,
  },
  readout: {
    display: "grid",
    alignContent: "start",
    minWidth: 0,
    paddingInlineEnd: tokens.spacingHorizontalXL,
    marginInlineEnd: tokens.spacingHorizontalXL,
    ...shorthands.borderRight(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    ":last-child": { borderRightStyle: "none", marginInlineEnd: 0, paddingInlineEnd: 0 },
  },
  label: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  value: {
    margin: 0,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
  },
  statusCount: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXXS },
  sub: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
    whiteSpace: "nowrap",
  },
  section: { display: "grid", minWidth: 0 },
  sectionHead: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalS,
    paddingBlockEnd: tokens.spacingVerticalS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  sectionTitle: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  muted: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  end: { marginInlineStart: "auto", fontSize: tokens.fontSizeBase200 },
  table: { width: "100%", borderCollapse: "collapse", fontVariantNumeric: "tabular-nums" },
  th: {
    paddingBlock: tokens.spacingVerticalS,
    textAlign: "start",
    fontWeight: tokens.fontWeightRegular,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  td: {
    height: "26px",
    paddingBlock: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase300,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    whiteSpace: "nowrap",
  },
  right: { textAlign: "end" },
  runCell: { display: "flex", alignItems: "baseline", gap: tokens.spacingHorizontalXS },
  chevron: { alignSelf: "center", color: tokens.colorNeutralForeground3 },
  runLabel: { fontWeight: tokens.fontWeightSemibold },
  job: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  oldest: { fontWeight: tokens.fontWeightSemibold },
  empty: {
    display: "grid",
    justifyItems: "start",
    rowGap: tokens.spacingVerticalM,
    maxWidth: "36rem",
  },
  emptyTitle: {
    margin: 0,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  emptyText: { margin: 0, color: tokens.colorNeutralForeground2 },
  command: { justifySelf: "stretch" },
});

export interface ProjectOverviewProps {
  projectName: string;
  experiments: readonly OverviewExperiment[];
  /** The project's runs from the run inventory (attempt rows). */
  rows: readonly WorkspaceRunRow[];
  /** The run inventory has not answered yet. */
  loading: boolean;
  /** The project Goal document, when there is one. */
  goal: { title: string; relPath: string } | null;
  now?: number;
  writeDeniedReason?: string | null;
  onOpenGoal: (relPath: string) => void;
  onOpenRun: (run: WorkspaceRunRow, view?: string) => void;
  onOpenRunById: (runId: string) => void;
  onOpenRuns: (filter?: string) => void;
  onOpenExperiment: (experimentId: string) => void;
  onNewExperiment: () => void;
  onResolve: (items: readonly AttentionItem[]) => Promise<void>;
  onReopen: (item: AttentionItem) => Promise<void>;
}

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const ProjectOverview = ({
  projectName,
  experiments,
  rows,
  loading,
  goal,
  now: fixedNow,
  writeDeniedReason,
  onOpenGoal,
  onOpenRun,
  onOpenRunById,
  onOpenRuns,
  onOpenExperiment,
  onNewExperiment,
  onResolve,
  onReopen,
}: ProjectOverviewProps): JSX.Element => {
  const styles = useStyles();
  // One clock for the page: every "ago", the now line and the wall time agree.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read the clock when the runs change
  const now = useMemo(() => fixedNow ?? Date.now(), [fixedNow, rows]);
  const readouts = useMemo(() => readoutsOf(experiments, rows, now), [experiments, rows, now]);
  // The open runs' metrics (the shared attempt read): the cause names the step reached.
  const attentionSources = useMemo(
    () =>
      attentionItemsOf(rows).open.map((item) => ({
        run: runSummaryFromRow(item.run),
        label: item.label,
        color: "",
      })),
    [rows],
  );
  const attentionSeries = useRunSeries(attentionSources, attentionSources.length > 0);
  const attention = useMemo(() => {
    const byRun = new Map(attentionSeries.runs.map((series) => [series.id, series]));
    return attentionItemsOf(rows, (runId) => byRun.get(runId));
  }, [rows, attentionSeries.runs]);
  const inFlight = useMemo(() => inFlightOf(rows), [rows]);
  const inFlightFacts = useInFlightFacts(inFlight);
  const timeline = useMemo(() => timelineOf(experiments, rows, now), [experiments, rows, now]);

  const header = (
    <header className={styles.header}>
      <h1 className={styles.title}>{projectName}</h1>
      {goal && (
        <span className={styles.goal}>
          <TargetRegular aria-hidden />
          <span className={styles.goalWord}>Goal</span>
          <Link onClick={() => onOpenGoal(goal.relPath)}>{goal.title}</Link>
        </span>
      )}
    </header>
  );

  if (experiments.length === 0) {
    return (
      <div className={styles.page}>
        {header}
        <div className={styles.empty}>
          <h2 className={styles.emptyTitle}>No experiments yet</h2>
          <p className={styles.emptyText}>
            An experiment holds one workflow and its runs. Create one when its work starts, not in
            advance.
          </p>
          <CommandBlock
            className={styles.command}
            command={`molab experiment create NAME -p ${projectName}`}
          />
          <Button
            appearance="primary"
            icon={<AddRegular />}
            disabled={Boolean(writeDeniedReason)}
            title={writeDeniedReason ?? undefined}
            onClick={onNewExperiment}
          >
            New experiment
          </Button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className={styles.page}>
        {header}
        <WorkbenchOperationState
          kind="loading"
          density="compact"
          title="Loading runs…"
          skeletonRows={4}
        />
      </div>
    );
  }

  const idle = readouts.running === 0 && readouts.queued === 0;
  const running = inFlight.filter((item) => item.status === "running");
  const oldest = running.length > 1 ? running[0]?.run.id : undefined;

  return (
    <div className={styles.page}>
      {header}
      <dl className={styles.readouts} aria-label="Project readouts">
        <div className={styles.readout}>
          <dt className={styles.label}>Now</dt>
          <dd className={styles.value}>
            {idle
              ? "Idle"
              : readouts.running > 0
                ? `${readouts.running} running`
                : `${readouts.queued} queued`}
          </dd>
          <dd className={styles.sub}>
            {idle || readouts.running === 0
              ? `${readouts.running} running · ${readouts.queued} queued`
              : `${readouts.queued} queued`}
          </dd>
        </div>
        <div className={styles.readout}>
          <dt className={styles.label}>Runs</dt>
          <dd className={styles.value}>{readouts.runCount}</dd>
          <dd className={styles.sub}>
            {plural(readouts.experimentCount, "experiment", "experiments")}
            {readouts.experimentsWithoutRuns > 0
              ? `, ${readouts.experimentsWithoutRuns} without runs`
              : ""}
          </dd>
        </div>
        {readouts.byStatus.length > 0 && (
          <div className={styles.readout}>
            <dt className={styles.label}>By status</dt>
            <dd className={styles.value}>
              {readouts.byStatus.map(({ status, count }) => (
                <span key={status} className={styles.statusCount}>
                  <StatusIcon status={status} />
                  {count}
                </span>
              ))}
            </dd>
            <dd className={styles.sub}>
              {readouts.byStatus.map(({ status }) => statusWord(status).toLowerCase()).join(" · ")}
            </dd>
          </div>
        )}
        <div className={styles.readout}>
          <dt className={styles.label}>Last activity</dt>
          <dd className={styles.value}>
            {readouts.lastActivity ? formatRelative(readouts.lastActivity.at, now) : ""}
          </dd>
          <dd className={styles.sub}>
            {readouts.lastActivity
              ? [readouts.lastActivity.experimentName, readouts.lastActivity.label]
                  .filter(Boolean)
                  .join(" · ")
              : ""}
          </dd>
        </div>
        <div className={styles.readout}>
          <dt className={styles.label}>Wall time</dt>
          <dd className={styles.value}>{formatDuration(readouts.wallSeconds)}</dd>
          <dd className={styles.sub}>
            {readouts.wallSeconds === null
              ? ""
              : `summed over ${plural(readouts.runCount, "run", "runs")}`}
          </dd>
        </div>
      </dl>

      {inFlight.length > 0 && (
        <section aria-labelledby="in-flight" className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 id="in-flight" className={styles.sectionTitle}>
              In flight
            </h2>
            <span className={styles.muted}>
              {readouts.running} running · {readouts.queued} queued · oldest heartbeat first
            </span>
            <Link className={styles.end} onClick={() => onOpenRuns("status:running,queued")}>
              Show in Runs
            </Link>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.th}>Run</th>
                <th className={mergeClasses(styles.th, styles.right)}>Step</th>
                <th className={mergeClasses(styles.th, styles.right)}>steps/s</th>
                <th className={mergeClasses(styles.th, styles.right)}>Last heard</th>
              </tr>
            </thead>
            <tbody>
              {inFlight.map((item) => {
                const progress = inFlightProgress(inFlightFacts.get(item.run.id));
                return (
                  <tr key={item.run.id}>
                    <td className={styles.td}>
                      <span className={styles.runCell}>
                        <StatusIcon status={item.status} />
                        <span className={styles.muted}>{item.run.experimentName}</span>
                        <ChevronRight12Regular aria-hidden className={styles.chevron} />
                        <Link
                          appearance="subtle"
                          className={styles.runLabel}
                          onClick={() => onOpenRun(item.run)}
                        >
                          {item.label}
                        </Link>
                        {item.jobId && <span className={styles.job}>{item.jobId}</span>}
                      </span>
                    </td>
                    <td className={mergeClasses(styles.td, styles.right)}>{progress.step}</td>
                    <td className={mergeClasses(styles.td, styles.right)}>{progress.speed}</td>
                    <td
                      className={mergeClasses(
                        styles.td,
                        styles.right,
                        item.run.id === oldest && styles.oldest,
                      )}
                    >
                      {item.lastHeard === null
                        ? "Not started"
                        : formatRelative(item.lastHeard, now)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <NeedsAttention
        open={attention.open}
        resolved={attention.resolved}
        now={now}
        writeDeniedReason={writeDeniedReason}
        onResolve={onResolve}
        onReopen={onReopen}
        onOpenRun={onOpenRun}
        onOpenRerun={(item) => item.rerun && onOpenRunById(item.rerun.runId)}
        onShowInRuns={() => onOpenRuns("status:failed,interrupted")}
      />

      <ProjectTimeline
        timeline={timeline}
        now={now}
        onOpenRun={(run) => onOpenRun(run)}
        onOpenExperiment={onOpenExperiment}
      />
    </div>
  );
};
