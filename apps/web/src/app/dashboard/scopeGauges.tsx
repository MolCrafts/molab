/**
 * The verdict line and the three gauges (Success, In flight, Duration) a scope
 * of runs is read by — the workspace, a project and an experiment: the runs'
 * worst latest status with counts that open the Runs they count, then the
 * gauges over the runs' latest attempts.
 */
import { Button, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { type JSX, type ReactNode, useMemo } from "react";
import {
  DialLegend,
  DurationRange,
  Instrument,
  InstrumentStrip,
  quantile,
  SuccessDial,
  UnitMeter,
} from "@/app/components/entity";
import { durationPointsOf, inFlightMarks, useOpenRun } from "@/app/dashboard/dashboardWidgets";
import type { ExperimentVerdict } from "@/app/renderers/experiment/experimentStory";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { countStatuses, FINISHED_GROUPS, isActiveStatus } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  button: {
    borderRadius: tokens.borderRadiusMedium,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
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
    [ui.media.regular]: {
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
});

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
}): JSX.Element | null => {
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
  // Until a run finishes there is no outcome or duration to gauge, and what is
  // in flight is the verdict line's own count: the strip would only repeat it.
  const finished = FINISHED_GROUPS.reduce((sum, id) => sum + counts[id], 0);
  if (finished === 0) return null;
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
        caption={
          [counts.running > 0 && `${counts.running} running`, queued > 0 && `${queued} queued`]
            .filter(Boolean)
            .join(" · ") || undefined
        }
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
      {/* No run has finished: there is no duration to show yet. */}
      {median === null ? null : (
        <Instrument
          title="Duration"
          figure={formatDuration(median)}
          caption={`median of ${durations.length} finished`}
        >
          {showRunDetails && <DurationRange seconds={durations} />}
        </Instrument>
      )}
    </InstrumentStrip>
  );
};
