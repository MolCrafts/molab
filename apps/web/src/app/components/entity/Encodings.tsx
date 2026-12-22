import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  typographyStyles,
} from "@fluentui/react-components";
import { type JSX, type ReactNode, useId } from "react";
import {
  CHART_GROUPS,
  type ChartGroupId,
  chartGroup,
  type StatusCounts,
  statusColor,
} from "@/app/status/vocabulary";

import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { StatusDistribution } from "./Dashboard";
import { BarInstrument } from "./InstrumentChart";

const useLayoutStyles = makeStyles({
  live: {
    animationName: { from: { opacity: 1 }, to: { opacity: ui.opacity.pulse } },
    animationDuration: ui.motion.pulse,
    animationIterationCount: "infinite",
    animationDirection: "alternate",
    "@media (prefers-reduced-motion: reduce)": { animationName: "none" },
  },
  factRow: {
    gridColumn: "span 4",
    display: "grid",
    gridTemplateColumns: "subgrid",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
  },
  grid: {
    display: "grid",
    alignItems: "flex-end",
    gap: tokens.spacingHorizontalM,
    paddingInline: tokens.spacingHorizontalS,
    paddingBottom: tokens.spacingVerticalXXS,
    ...typographyStyles.caption1,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  // The axis labels share one line. A label that does not fit wraps onto a
  // second line that is clipped, so two labels never print over each other.
  detail: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: tokens.spacingHorizontalS,
    height: tokens.lineHeightBase200,
    overflow: "hidden",
  },
  overlay: {
    whiteSpace: "nowrap",
  },
  scheduleOverlay: {
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
  ol: {
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderTopStyle: "solid",
      borderTopWidth: ui.marker.hairline,
      borderBottomWidth: ui.marker.hairline,
      ...shorthands.borderColor(tokens.colorNeutralStroke2),
    },
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  scheduleGrid: {
    display: "grid",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalS,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  scheduleDetail: {
    position: "relative",
    height: ui.glyph.tiny,
  },
  scheduleOverlay2: {
    position: "absolute",
    insetBlock: "0",
    width: ui.marker.hairline,
    backgroundColor: tokens.colorNeutralStroke2,
  },
  scheduleOverlay3: {
    position: "absolute",
    insetBlock: "0",
    right: "0",
    width: ui.marker.hairline,
    backgroundColor: tokens.colorNeutralForeground3,
  },
  scheduleOverlay4: {
    position: "absolute",
    top: "calc(1 / 2 * 100%)",
    height: ui.marker.regular,
    transform: `translateY(${ui.offset.center})`,
    borderRadius: tokens.borderRadiusMedium,
  },
  scheduleOverlay5: {
    position: "absolute",
    insetBlock: "0",
    left: "0",
    display: "flex",
    alignItems: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  identifier: {
    textAlign: "right",
    ...typographyStyles.caption1,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  li: {
    minWidth: "0",
  },
  ul: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXS,
  },
  statusLegendLi: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  statusLegendDetail: {
    width: ui.marker.small,
    height: ui.marker.small,
    borderRadius: tokens.borderRadiusCircular,
  },
  statusLegendDetail2: {
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralForeground1),
    backgroundColor: "transparent",
  },
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  statusBreakdownUl: {
    display: "grid",
    gridTemplateColumns: `fit-content(${ui.column.detail}) minmax(${ui.column.count},1fr) auto auto`,
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
  },
  statusBreakdownCaption: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  statusBreakdownCaption2: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  statusDistribution: {
    justifyContent: "flex-end",
  },
  statusBreakdownCaption3: {
    textAlign: "right",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
  statusBreakdownCaption4: {
    textAlign: "right",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
  },
  text: {
    color: tokens.colorStatusDangerForeground1,
  },
  statusBreakdownText: {
    color: tokens.colorNeutralForeground2,
  },
  statusBreakdownLi: {
    gridColumn: "span 4 / span 4",
    display: "grid",
    minWidth: "0",
    gridTemplateColumns: "subgrid",
  },
  button: {
    width: "100%",
    textAlign: "left",
  },
  statusBreakdownDetail: {
    paddingBlock: tokens.spacingVerticalXS,
  },
});

// ── Histogram ────────────────────────────────────────────────────────────────

interface HistogramProps {
  values: number[];
  /** Bucket count; clamped to the sample size. */
  bins?: number;
  /** Renders a domain value as text (axis ticks, tooltips, the summary line). */
  format: (value: number) => string;
  /** What one observation is, for the summary line ("runs", "attempts"). */
  unit: string;
  ariaLabel: string;
  className?: string;
  /** Pixel height of the columns. Omit for the shared default. */
  height?: number;
}

export interface HistogramBucket {
  from: number;
  to: number;
  count: number;
}

/**
 * Equal-width buckets over the sample's own range. Exported because bucketing
 * is the part of a histogram that can be wrong without looking wrong.
 */
export const histogramBuckets = (values: number[], bins: number): HistogramBucket[] => {
  if (values.length === 0) return [];
  const sorted = [...values].sort((left, right) => left - right);
  const min = sorted[0] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;
  const span = max - min;
  // Every observation identical: one bucket. Splitting a zero-width range into
  // `bins` buckets draws empty columns that share a key and mean nothing.
  if (span === 0) return [{ from: min, to: max, count: sorted.length }];
  const count = Math.max(1, Math.min(bins, sorted.length));
  const totals = new Array<number>(count).fill(0);
  for (const value of sorted) {
    const index = Math.min(count - 1, Math.floor(((value - min) / span) * count));
    totals[index] = (totals[index] ?? 0) + 1;
  }
  return totals.map((total, index) => ({
    from: min + (span * index) / count,
    to: min + (span * (index + 1)) / count,
    count: total,
  }));
};

const quantile = (sorted: number[], fraction: number): number => {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * fraction;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  const lowValue = sorted[low] ?? 0;
  if (low === high) return lowValue;
  return lowValue + ((sorted[high] ?? lowValue) - lowValue) * (index - low);
};

/**
 * Distribution of a measured quantity. A median alone changes no decision; the
 * spread does. Drawn by Vega-Lite, not a hand-built bar.
 */
export const Histogram = ({
  values,
  bins = 12,
  format,
  unit,
  ariaLabel,
  className,
  height,
}: HistogramProps): JSX.Element | null => {
  if (values.length === 0) return null;

  const sorted = [...values].sort((left, right) => left - right);
  const min = sorted[0] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;
  const median = quantile(sorted, 0.5);
  const buckets = histogramBuckets(sorted, bins);
  const mid = Math.floor((buckets.length - 1) / 2);
  const tick = (value: number): string => format(value).replace(/ /g, "\u00a0");
  const minLabel = tick(min);
  const maxLabel = tick(max);
  const medianLabel = tick(median);
  const showMedian = medianLabel !== minLabel && medianLabel !== maxLabel;

  return (
    <BarInstrument
      className={className}
      height={height}
      label={`${ariaLabel}. Median ${format(median)}, ${sorted.length} ${unit}.`}
      bars={buckets.map((bucket, index) => ({
        id: `${bucket.from}-${bucket.to}`,
        value: bucket.count,
        label:
          index === 0
            ? minLabel
            : index === buckets.length - 1 && maxLabel !== minLabel
              ? maxLabel
              : index === mid && showMedian
                ? medianLabel
                : "",
        tooltip: `${format(bucket.from)} to ${format(bucket.to)}: ${bucket.count} ${unit}`,
      }))}
    />
  );
};

// ── Schedule (attempt / run timeline) ────────────────────────────────────────

export interface ScheduleItem {
  id: string;
  label: string;
  detail?: string;
  /** Epoch ms; null when the item never started. */
  start: number | null;
  /** Epoch ms; null while still running (drawn to "now"). */
  end: number | null;
  status: ChartGroupId | null;
  /** Wraps the row when the item is openable. */
  render?: (children: ReactNode) => ReactNode;
}

const SCHEDULE_COLUMNS = `minmax(0,${ui.measure.small}) minmax(0,1fr) ${ui.column.symbol}`;

const pad2 = (value: number): string => value.toString().padStart(2, "0");

/** Clock when the window is short; month-day and clock when it spans days. */
const formatScheduleAxis = (ms: number, spanMs: number): string => {
  const date = new Date(ms);
  const clock = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  if (spanMs < 36 * 60 * 60 * 1000) return clock;
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${clock}`;
};

interface ScheduleProps {
  items: ScheduleItem[];
  /** Rendered when every item lacks a start instant. */
  empty?: ReactNode;
  className?: string;
}

/**
 * When work ran, on one shared axis. Answers "did the retry get further, and
 * was it slower?" — a question a column of timestamps makes the reader compute.
 * One line per item; the clock sits on top and a rule marks now.
 */
export const Schedule = ({ items, empty, className }: ScheduleProps): ReactNode => {
  const layoutStyles = useLayoutStyles();

  const now = Date.now();
  const starts = items.map((item) => item.start).filter((value): value is number => value !== null);
  if (starts.length === 0) return empty ?? null;

  const min = Math.min(...starts);
  const max = Math.max(now, ...items.map((item) => item.end ?? now), min + 1);
  const span = Math.max(1, max - min);
  const ticks = [0, 1 / 3, 2 / 3].map((fraction) => min + span * fraction);
  const pct = (ms: number): string => `${(((ms - min) / span) * 100).toFixed(3)}%`;
  // A short window prints the same minute more than once; print it once.
  const axisLabels = [...new Set(ticks.map((tick) => formatScheduleAxis(tick, span)))];

  return (
    <div className={className}>
      <div
        aria-hidden
        className={layoutStyles.grid}
        style={{ gridTemplateColumns: SCHEDULE_COLUMNS }}
      >
        <span />
        <span className={layoutStyles.detail}>
          {axisLabels.map((label) => (
            <span key={label} className={layoutStyles.overlay}>
              {label}
            </span>
          ))}
          <span className={layoutStyles.scheduleOverlay}>now</span>
        </span>
        <span />
      </div>
      <ol className={layoutStyles.ol}>
        {items.map((item) => {
          const start = item.start;
          const end = item.end ?? now;
          const left = start === null ? 0 : ((start - min) / span) * 100;
          const width = start === null ? 0 : Math.max(0.8, ((end - start) / span) * 100);
          const fill = item.status
            ? statusColor(chartGroup(item.status).tone)
            : tokens.colorNeutralStroke1;
          const duration = start === null ? "" : formatDuration(Math.max(0, end - start) / 1000);
          const statusWord = CHART_GROUPS.find((group) => group.id === item.status)?.label ?? null;
          const title = [item.label, item.detail, statusWord, duration]
            .filter((part) => part != null && part !== "")
            .join(" · ");
          const row = (
            <span
              className={layoutStyles.scheduleGrid}
              style={{ gridTemplateColumns: SCHEDULE_COLUMNS }}
              title={title}
            >
              <span className={layoutStyles.label}>{item.label}</span>
              <span className={layoutStyles.scheduleDetail}>
                {ticks.slice(1).map((tick) => (
                  <span
                    key={tick}
                    aria-hidden
                    className={layoutStyles.scheduleOverlay2}
                    style={{ left: pct(tick) }}
                  />
                ))}
                <span aria-hidden className={layoutStyles.scheduleOverlay3} />
                {start !== null ? (
                  <span
                    className={mergeClasses(
                      layoutStyles.scheduleOverlay4,
                      item.end === null && layoutStyles.live,
                    )}
                    style={{
                      backgroundColor: fill,
                      left: `${left}%`,
                      width: `${Math.min(100 - left, width)}%`,
                    }}
                  />
                ) : (
                  <span className={layoutStyles.scheduleOverlay5}>
                    {statusWord ?? "not started"}
                  </span>
                )}
              </span>
              <span className={layoutStyles.identifier}>{duration}</span>
            </span>
          );
          return (
            <li key={item.id} className={layoutStyles.li}>
              {item.render ? item.render(row) : row}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

// ── StatusLegend + StatusBreakdown ───────────────────────────────────────────

/** One legend for a whole page of small multiples, so no bar is colour-alone. */
export const StatusLegend = ({ className }: { className?: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ul className={mergeClasses(layoutStyles.ul, className)}>
      {CHART_GROUPS.map((group) => (
        <li key={group.id} className={layoutStyles.statusLegendLi}>
          <span
            aria-hidden
            className={mergeClasses(
              layoutStyles.statusLegendDetail,
              group.outline && layoutStyles.statusLegendDetail2,
            )}
            style={group.outline ? undefined : { backgroundColor: group.color }}
          />
          {group.label}
        </li>
      ))}
    </ul>
  );
};

export interface BreakdownGroup {
  id: string;
  label: string;
  /** Quiet second line — an axis value's run count, a backend's cluster. */
  detail?: ReactNode;
  counts: StatusCounts;
  onSelect?: () => void;
}

interface StatusBreakdownProps {
  groups: BreakdownGroup[];
  /** Column label above the group names. */
  caption?: string;
  className?: string;
}

/**
 * The same status mix, repeated across groups — experiments in a project,
 * values of a swept parameter, backends in a workspace. Small multiples, so the
 * outlier is found by shape instead of by reading every row's numbers.
 */
export const StatusBreakdown = ({
  groups,
  caption,
  className,
}: StatusBreakdownProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const captionId = useId();
  return (
    <div className={mergeClasses(layoutStyles.content, className)}>
      {caption != null && (
        <p id={captionId} className={layoutStyles.caption}>
          {caption}
        </p>
      )}
      <ul
        aria-labelledby={caption != null ? captionId : undefined}
        className={layoutStyles.statusBreakdownUl}
      >
        {groups.map((group) => {
          const body = (
            <>
              <span className={layoutStyles.li}>
                <span className={layoutStyles.statusBreakdownCaption} title={group.label}>
                  {group.label}
                </span>
                {group.detail != null && (
                  <span className={layoutStyles.statusBreakdownCaption2}>{group.detail}</span>
                )}
              </span>
              <StatusDistribution
                counts={group.counts}
                variant="meter"
                className={layoutStyles.statusDistribution}
              />
              <span className={layoutStyles.statusBreakdownCaption3}>{group.counts.total}</span>
              <span
                className={mergeClasses(
                  layoutStyles.statusBreakdownCaption4,
                  group.counts.failed > 0 ? layoutStyles.text : layoutStyles.statusBreakdownText,
                )}
              >
                {group.counts.failed > 0
                  ? `${Math.round((group.counts.failed / group.counts.total) * 100)}% failed`
                  : "none failed"}
              </span>
            </>
          );
          // Rows share the list's columns, so every bar starts at the longest label.
          const layout = layoutStyles.factRow;
          return (
            <li key={group.id} className={layoutStyles.statusBreakdownLi}>
              {group.onSelect ? (
                <Button
                  onClick={group.onSelect}
                  className={mergeClasses(layout, layoutStyles.button)}
                  appearance="subtle"
                  size="small"
                >
                  {body}
                </Button>
              ) : (
                <span className={mergeClasses(layout, layoutStyles.statusBreakdownDetail)}>
                  {body}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
