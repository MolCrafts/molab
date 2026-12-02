/**
 * Experiment Overview (Figma L03-1, L03-2, L03-8): level 2 is one verdict line
 * — the runs' worst latest status, “1 failed · 1 interrupted of 12 runs”, and
 * what is still active — whose counts open Runs filtered to them; level 3 is
 * one line naming what the runs that need attention share. Then three gauges
 * (Success, In flight, Duration) and two charts: the outcome by a swept
 * parameter (or by task) and the key result on the swept axis. An experiment
 * with no runs says what is missing, in order.
 */
import { Button, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ChoiceToggle,
  DialLegend,
  DurationRange,
  formatSpan,
  GaugeSection,
  Instrument,
  InstrumentStrip,
  MixChart,
  OverviewCanvas,
  quantile,
  StatusGlyphLegend,
  SuccessDial,
  SweepChart,
  UnitMeter,
} from "@/app/components/entity";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { durationPointsOf, inFlightMarks, useOpenRun } from "@/app/dashboard/dashboardWidgets";
import { varyingParameterKeys } from "@/app/renderers/entityWorkbenchData";
import {
  declaredCellCount,
  type ExperimentVerdict,
  experimentVerdict,
  outcomeByParameter,
} from "@/app/renderers/experiment/experimentStory";
import { useTaskOutcome } from "@/app/renderers/experiment/useTaskOutcome";
import { experimentSweep, keyMetric } from "@/app/renderers/run/runCompare";
import { useRunSiblings } from "@/app/renderers/run/useRunSiblings";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { countStatuses, isActiveStatus } from "@/app/status/vocabulary";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";

const useLayoutStyles = makeStyles({
  button: {
    borderRadius: tokens.borderRadiusMedium,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  section: {
    minWidth: "0",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  h2: {
    minWidth: "0",
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    "@media (width >= 40rem)": {
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },
  },
  linkText: {
    fontWeight: tokens.fontWeightSemibold,
  },
  verdictLinkText: {
    color: tokens.colorNeutralForeground2,
  },
  verdictLinkText2: {
    color: tokens.colorNeutralForeground1,
  },
  verdictLinkText3: {
    marginLeft: "auto",
    flexShrink: "0",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
  label: {
    marginLeft: tokens.spacingHorizontalXXL,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  gaugesRow: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalL,
  },
  grid: {
    display: "grid",
    minWidth: "0",
    columnGap: "48px",
    rowGap: tokens.spacingVerticalXXXL,
    "@media (width >= 64rem)": {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
  },
  chartsText: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  statusGlyphLegend: {
    paddingTop: tokens.spacingVerticalL,
  },
});

const TASK_AXIS = "\u0000task";
const RUN_WORDING = { unit: ["run", "runs"] } as const;
const TASK_WORDING = { unit: ["task", "tasks"] } as const;

export interface ExperimentOverviewProps {
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  /** The same runs as the workspace inventory has them (attempt rows), for the gauges. */
  rows: readonly WorkspaceRunRow[];
  /** The rows are a truncated page. */
  partial: boolean;
  hasWorkflow: boolean;
  onOpenRuns: (filter?: string) => void;
  onPreviewRun: (runId: string) => void;
  onOpenWorkflow: () => void;
  onNewRun: () => void;
}

const LinkText = ({
  children,
  onClick,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return onClick ? (
    <Button
      appearance="transparent"
      type="button"
      onClick={onClick}
      className={mergeClasses(layoutStyles.button, className)}
    >
      {children}
    </Button>
  ) : (
    <span className={className}>{children}</span>
  );
};

/** Level 2 and 3. The counts are links to the Runs they count. Shared with the project (L02). */
export const Verdict = ({
  verdict,
  onOpenRuns,
}: {
  verdict: ExperimentVerdict;
  onOpenRuns: (filter?: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // Icon OR text (retrofit R3): the glyph carries the status; the subject says what.
  const quiet = verdict.state === "planned" || verdict.state === "empty";
  return (
    <section aria-label={`${verdict.word} ${verdict.subject}`} className={layoutStyles.section}>
      <div className={layoutStyles.row}>
        <StatusIcon status={verdict.status} />
        <h2 className={layoutStyles.h2}>
          <LinkText
            className={mergeClasses(
              layoutStyles.linkText,
              quiet ? layoutStyles.verdictLinkText : layoutStyles.verdictLinkText2,
            )}
            onClick={
              verdict.subjectFilter
                ? () => onOpenRuns(verdict.subjectFilter ?? undefined)
                : undefined
            }
          >
            {verdict.subject}
          </LinkText>
        </h2>
        {verdict.aside ? (
          <LinkText
            className={layoutStyles.verdictLinkText3}
            onClick={
              verdict.asideFilter ? () => onOpenRuns(verdict.asideFilter ?? undefined) : undefined
            }
          >
            {verdict.aside}
          </LinkText>
        ) : null}
      </div>
      {verdict.evidence ? (
        <p className={layoutStyles.label} title={verdict.evidence}>
          {verdict.evidence}
        </p>
      ) : null}
    </section>
  );
};

/** Success · In flight · Duration, over the runs' latest attempts. Shared with the project (L02). */
export const Gauges = ({
  runs,
  rows,
  partial,
  onOpenRuns,
  label = "Experiment gauges",
  showRunDetails = false,
}: {
  label?: string;
  showRunDetails?: boolean;
  /** Each run with its latest status. */
  runs: readonly { status: string }[];
  rows: readonly WorkspaceRunRow[];
  partial: boolean;
  onOpenRuns: (filter?: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const counts = useMemo(() => countStatuses(runs.map((run) => run.status)), [runs]);
  const durations = useMemo(() => durationPointsOf(rows).map((point) => point.seconds), [rows]);
  const median = useMemo(
    () =>
      durations.length > 0
        ? quantile(
            [...durations].sort((left, right) => left - right),
            0.5,
          )
        : null,
    [durations],
  );
  const marks = useMemo(() => inFlightMarks(rows, median), [rows, median]);
  const openRun = useOpenRun(rows);
  // In flight is running + queued; a run that was never submitted is charted with
  // queued but is not in flight (the verdict's "n active" counts the same runs).
  const inFlight = useMemo(() => runs.filter((run) => isActiveStatus(run.status)).length, [runs]);
  const queued = inFlight - counts.running;
  return (
    <InstrumentStrip label={label}>
      <Instrument>
        <span className={layoutStyles.gaugesRow}>
          <SuccessDial counts={counts} onPick={(status) => onOpenRuns(`status:${status}`)} />
          <DialLegend counts={counts} unit={["run", "runs"]} partial={partial} />
        </span>
      </Instrument>
      <Instrument
        title="In flight"
        figure={inFlight}
        caption={`${counts.running} running · ${queued} queued`}
        onSelect={() => onOpenRuns("status:running,queued")}
        selectLabel={`In flight: ${counts.running} running, ${queued} queued runs. Open them`}
      >
        {showRunDetails && (
          <UnitMeter
            emptyLabel="Idle"
            label={`${counts.running} running, ${queued} queued`}
            marks={marks}
            reference={median !== null && counts.running > 0 ? 0.5 : undefined}
            onPick={openRun}
          />
        )}
      </Instrument>
      <Instrument
        title="Duration"
        figure={median === null ? "—" : formatSpan(median)}
        caption={median === null ? undefined : `median of ${durations.length} finished`}
      >
        {showRunDetails && median !== null && <DurationRange seconds={durations} />}
      </Instrument>
    </InstrumentStrip>
  );
};

/** Outcome by a swept parameter or by task, and the key result on the swept axis. */
const Charts = ({
  experiment,
  runs,
  onOpenRuns,
  onPreviewRun,
}: {
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  onOpenRuns: (filter?: string) => void;
  onPreviewRun: (runId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // Numeric swept axes first (the one with most values leads), then words.
  const axes = useMemo(() => {
    const keys = varyingParameterKeys(runs.map((run) => ({ parameters: run.parameters ?? {} })));
    const numeric = (key: string): number =>
      runs.every((run) => typeof (run.parameters?.[key] ?? 0) === "number") ? 1 : 0;
    const distinct = (key: string): number =>
      new Set(runs.map((run) => JSON.stringify(run.parameters?.[key]))).size;
    return [...keys].sort(
      (left, right) =>
        numeric(right) - numeric(left) ||
        distinct(right) - distinct(left) ||
        left.localeCompare(right),
    );
  }, [runs]);
  // `?by=task` (a task Preview's “Outcome in runs”, L06) opens the outcome by task.
  const [searchParams] = useSearchParams();
  const asked = searchParams.get("by");
  const [picked, setPicked] = useState<string | null>(asked === "task" ? TASK_AXIS : asked);
  const axis =
    picked && (picked === TASK_AXIS || axes.includes(picked)) ? picked : (axes[0] ?? TASK_AXIS);
  const tasks = useTaskOutcome(runs, axis === TASK_AXIS);
  const groups = useMemo(
    () =>
      axis === TASK_AXIS
        ? tasks.groups
        : outcomeByParameter(
            runs.map((run) => ({ id: run.id, status: run.status, parameters: run.parameters })),
            axis,
          ),
    [axis, runs, tasks.groups],
  );
  const { siblings, loading } = useRunSiblings(
    { id: "", experimentId: experiment.id },
    { results: true },
  );
  const sweep = useMemo(() => {
    const metric = keyMetric({ results: null }, siblings);
    return experimentSweep(siblings, metric);
  }, [siblings]);
  const choices = [
    ...axes.map((key) => ({ value: key, label: key })),
    { value: TASK_AXIS, label: "task" },
  ];
  return (
    <div className={layoutStyles.grid}>
      <GaugeSection
        title="Outcome"
        readout={
          axis === TASK_AXIS ? "latest attempt of each run, by task" : "latest attempt of each run"
        }
        control={
          choices.length > 1 ? (
            <ChoiceToggle label="Outcome by" value={axis} choices={choices} onChange={setPicked} />
          ) : undefined
        }
      >
        {groups.length === 0 ? (
          <p className={layoutStyles.chartsText}>
            {axis === TASK_AXIS ? "No attempt has recorded tasks yet." : "No runs yet."}
          </p>
        ) : (
          <>
            <MixChart
              groups={groups}
              label={axis === TASK_AXIS ? "Outcome by task" : `Outcome by ${axis}`}
              wording={axis === TASK_AXIS ? TASK_WORDING : RUN_WORDING}
              onPick={
                axis === TASK_AXIS
                  ? undefined
                  : (id) => {
                      const value = (() => {
                        try {
                          return JSON.parse(id) as unknown;
                        } catch {
                          return undefined;
                        }
                      })();
                      if (value !== undefined) onOpenRuns(`${axis}:${String(value)}`);
                    }
              }
            />
            <StatusGlyphLegend className={layoutStyles.statusGlyphLegend} />
          </>
        )}
      </GaugeSection>
      {sweep ? (
        <GaugeSection
          title={`${sweep.metric} across ${sweep.axisKey}`}
          readout={`${sweep.siblingsWithResult} runs with a result`}
        >
          <SweepChart
            points={sweep.points}
            selfSeries={null}
            label={`${sweep.metric} of every run across ${sweep.axisKey}`}
            onPick={onPreviewRun}
          />
        </GaugeSection>
      ) : loading ? null : (
        <GaugeSection title="Key result">
          <p className={layoutStyles.chartsText}>
            No run reported a numeric result on a swept parameter yet.
          </p>
        </GaugeSection>
      )}
    </div>
  );
};

export const ExperimentOverview = ({
  experiment,
  runs,
  rows,
  partial,
  hasWorkflow,
  onOpenRuns,
  onPreviewRun,
  onOpenWorkflow,
  onNewRun,
}: ExperimentOverviewProps): JSX.Element => {
  const verdict = useMemo(
    () =>
      experimentVerdict(
        runs.map((run) => ({
          id: run.id,
          status: run.status,
          parameters: run.parameters,
          errorMessage: run.errorMessage,
        })),
        { declaredCells: declaredCellCount(experiment.parameterSpace) },
      ),
    [runs, experiment.parameterSpace],
  );
  return (
    <OverviewCanvas>
      {runs.length > 0 && <Verdict verdict={verdict} onOpenRuns={onOpenRuns} />}
      {runs.length === 0 ? (
        <EmptyState
          title="No runs yet"
          action={
            <Button appearance="primary" onClick={hasWorkflow ? onNewRun : onOpenWorkflow}>
              {hasWorkflow ? "New run" : "Open workflow"}
            </Button>
          }
        />
      ) : (
        <>
          <Gauges
            showRunDetails
            runs={runs}
            rows={rows}
            partial={partial}
            onOpenRuns={onOpenRuns}
          />
          <Charts
            experiment={experiment}
            runs={runs}
            onOpenRuns={onOpenRuns}
            onPreviewRun={onPreviewRun}
          />
        </>
      )}
    </OverviewCanvas>
  );
};
