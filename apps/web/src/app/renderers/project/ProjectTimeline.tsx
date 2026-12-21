import { ui } from "@/lib/ui-tokens";
/**
 * Project · Overview · Timeline (frame 211:6742): local time, one lane per run,
 * grouped by experiment. Each attempt is a bar in its run's status colour
 * (Stopped and Queued are outlines), attempts of one run are joined by a
 * hairline, and the lane ends in the run's status glyph. A teal "now" line
 * closes the window; the legend lists only the statuses drawn. Experiments
 * without runs share one row at the bottom.
 */

import { Link, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { type JSX, useMemo } from "react";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import type { ProjectTimeline as Timeline } from "@/app/renderers/project/overviewModel";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { type StatusKey, statusColor, statusWord } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDate, formatDateTime } from "@/lib/format";

const laneHeight = `calc(${tokens.lineHeightBase200} + ${tokens.spacingVerticalS})`;

const useStyles = makeStyles({
  root: { display: "grid", minWidth: 0 },
  head: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalXS,
    paddingBlockEnd: tokens.spacingVerticalS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  title: workbenchLayout.sectionTitle,
  muted: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalM,
    marginInlineStart: "auto",
    margin: 0,
    padding: 0,
    listStyle: "none",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  legendItem: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  body: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: `minmax(${ui.column.description}, ${ui.measure.tile}) minmax(0, 1fr)`,
  },
  group: {
    gridColumn: "1 / -1",
    display: "grid",
    gridTemplateColumns: "subgrid",
    paddingBlock: tokens.spacingVerticalXS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  groupHead: {
    gridColumn: "1 / -1",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minHeight: ui.glyph.large,
  },
  groupName: {
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  counts: { display: "inline-flex", gap: tokens.spacingHorizontalS },
  count: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    "& svg": { width: ui.glyph.tiny, height: ui.glyph.tiny },
  },
  laneLabel: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
    height: laneHeight,
    padding: 0,
    paddingInlineStart: tokens.spacingHorizontalM,
    cursor: "pointer",
    textAlign: "start",
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase200,
    lineHeight: laneHeight,
    whiteSpace: "nowrap",
    overflow: "hidden",
    "&:hover": { textDecorationLine: "underline" },
    "&:focus-visible": {
      outline: `${ui.marker.rule} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: `calc(-1 * ${ui.marker.rule})`,
    },
  },
  laneText: { overflow: "hidden", textOverflow: "ellipsis" },
  job: {
    flexShrink: 0,
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground3,
  },
  track: { position: "relative", height: laneHeight },
  bar: {
    position: "absolute",
    top: ui.ratio.half,
    transform: `translateY(${ui.offset.center})`,
    height: ui.marker.small,
    minWidth: ui.marker.accent,
    boxSizing: "border-box",
  },
  joint: {
    position: "absolute",
    top: ui.ratio.half,
    transform: `translateY(${ui.offset.center})`,
    height: tokens.strokeWidthThin,
    backgroundColor: tokens.colorNeutralStroke1,
  },
  end: {
    position: "absolute",
    top: ui.ratio.half,
    transform: `translateY(${ui.offset.center})`,
    display: "inline-flex",
    marginInlineStart: tokens.spacingHorizontalXS,
    "& svg": { width: ui.glyph.tiny, height: ui.glyph.tiny },
  },
  grid: {
    position: "absolute",
    insetBlock: 0,
    gridColumn: "2",
    pointerEvents: "none",
  },
  gridLine: {
    position: "absolute",
    insetBlock: 0,
    width: tokens.strokeWidthThin,
    backgroundColor: tokens.colorNeutralStroke2,
  },
  nowLine: {
    position: "absolute",
    insetBlock: 0,
    width: tokens.strokeWidthThin,
    backgroundColor: tokens.colorBrandForeground1,
  },
  empty: {
    gridColumn: "1 / -1",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalXS,
    minHeight: ui.row.small,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  emptyItem: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  axis: { position: "relative", gridColumn: "2", height: ui.row.compact },
  tick: {
    position: "absolute",
    top: tokens.spacingVerticalSNudge,
    transform: `translateX(${ui.offset.center})`,
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  // The now line runs down through the axis; the word sits on the page colour above it.
  nowTick: {
    color: tokens.colorBrandForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalXXS,
  },
});

/** Outlined bars: work that has not run its course (Queued) or ended short of its goal (Stopped). */
const OUTLINED: ReadonlySet<StatusKey> = new Set(["queued", "stopped"]);

export interface ProjectTimelineProps {
  timeline: Timeline;
  now: number;
  onOpenRun: (run: WorkspaceRunRow) => void;
  onOpenExperiment: (experimentId: string) => void;
}

export const ProjectTimeline = ({
  timeline,
  now,
  onOpenRun,
  onOpenExperiment,
}: ProjectTimelineProps): JSX.Element => {
  const styles = useStyles();
  const { domain } = timeline;
  const at = useMemo(
    () => (domain ? (ms: number) => (100 * (ms - domain[0])) / (domain[1] - domain[0]) : () => 0),
    [domain],
  );
  const pct = (value: number): string => `${Math.min(100, Math.max(0, value))}%`;

  return (
    <section aria-labelledby="project-timeline" className={styles.root}>
      <div className={styles.head}>
        <h2 id="project-timeline" className={styles.title}>
          Timeline
        </h2>
        <span className={styles.muted}>local time, one lane per run</span>
        {timeline.present.length > 0 && (
          <ul aria-label="Legend" className={styles.legend}>
            {timeline.present.map((status) => (
              <li key={status} className={styles.legendItem}>
                <StatusIcon status={status} />
                {statusWord(status)}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={styles.body}>
        {domain && (
          <div className={styles.grid} style={{ left: 0, right: 0 }} aria-hidden>
            {timeline.days.map((day) => (
              <span key={day} className={styles.gridLine} style={{ left: pct(at(day)) }} />
            ))}
            <span className={styles.nowLine} style={{ left: pct(at(now)) }} />
          </div>
        )}
        {timeline.groups.map((group) => (
          <div key={group.experiment.id} className={styles.group}>
            <div className={styles.groupHead}>
              <Link
                as="button"
                appearance="subtle"
                className={styles.groupName}
                onClick={() => onOpenExperiment(group.experiment.id)}
              >
                {group.experiment.name}
              </Link>
              <span className={styles.counts}>
                {group.byStatus.map(({ status, count }) => (
                  <span key={status} className={styles.count}>
                    <StatusIcon status={status} />
                    {count}
                  </span>
                ))}
              </span>
            </div>
            {group.lanes.map((lane) => {
              const color = statusColor(lane.status);
              const outlined = OUTLINED.has(lane.status);
              const first = lane.spans[0]?.[0] ?? 0;
              const last = lane.spans[lane.spans.length - 1]?.[1] ?? first;
              const name = [lane.label, lane.jobId].filter(Boolean).join(" ");
              const when = `${formatDateTime(first)} to ${formatDateTime(last)}`;
              return (
                <div key={lane.run.id} style={{ display: "contents" }}>
                  <Link
                    as="button"
                    appearance="subtle"
                    className={styles.laneLabel}
                    title={`${name} · ${statusWord(lane.status)} · ${when}`}
                    onClick={() => onOpenRun(lane.run)}
                  >
                    <span className={styles.laneText}>{lane.label}</span>
                    {lane.jobId && <span className={styles.job}>{lane.jobId}</span>}
                  </Link>
                  <div
                    className={styles.track}
                    role="img"
                    aria-label={`${name}: ${statusWord(lane.status)}, ${when}`}
                  >
                    {lane.spans.length > 1 && (
                      <span
                        className={styles.joint}
                        style={{ left: pct(at(first)), width: pct(at(last) - at(first)) }}
                      />
                    )}
                    {lane.spans.map(([start, end]) => (
                      <span
                        key={start}
                        className={styles.bar}
                        style={{
                          left: pct(at(start)),
                          width: pct(at(end) - at(start)),
                          backgroundColor: outlined ? tokens.colorNeutralBackground1 : color,
                          border: outlined ? `${tokens.strokeWidthThin} solid ${color}` : undefined,
                        }}
                      />
                    ))}
                    <span className={styles.end} style={{ left: pct(at(last)) }}>
                      <StatusIcon status={lane.status} />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {timeline.empty.length > 0 && (
          <div className={styles.empty}>
            {timeline.empty.map((experiment) => (
              <span key={experiment.id} className={styles.emptyItem}>
                <Link
                  as="button"
                  appearance="subtle"
                  className={styles.groupName}
                  onClick={() => onOpenExperiment(experiment.id)}
                >
                  {experiment.name}
                </Link>
                <StatusIcon status="none" />
                <span className={styles.muted}>No runs</span>
              </span>
            ))}
          </div>
        )}
        {domain && (
          <div className={styles.axis} aria-hidden>
            {timeline.days.map((day) => (
              <span key={day} className={styles.tick} style={{ left: pct(at(day)) }}>
                {formatDate(day)}
              </span>
            ))}
            <span
              className={mergeClasses(styles.tick, styles.nowTick)}
              style={{ left: pct(at(now)) }}
            >
              now
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
