import { DonutChart } from "@fluentui/react-charts";
import {
  Body1,
  Body1Strong,
  makeStyles,
  Subtitle2,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import type { JSX, ReactNode } from "react";
import { STATUS, type StatusKey, statusColor } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";
import { Muted } from "./ViewLayout";

/**
 * The top of an Overview: the whole as a small donut, its parts as counts, and
 * a few facts. It reads the same for five tasks and for a thousand runs.
 */

export interface StatusCount {
  status: StatusKey;
  count: number;
}

/** From the finished to the unstarted to what needs a person. */
const BAND_ORDER: readonly StatusKey[] = [
  "succeeded",
  "running",
  "queued",
  "none",
  "stopped",
  "cancelled",
  "interrupted",
  "failed",
  "problem",
];

/** The statuses present, counted, in the band's order. */
export const countsOf = (statuses: readonly StatusKey[]): StatusCount[] =>
  BAND_ORDER.map((status) => ({
    status,
    count: statuses.filter((item) => item === status).length,
  })).filter((item) => item.count > 0);

/** In a count, `none` is work that has not started, not an empty container. */
export const countWord = (status: StatusKey): string =>
  status === "none" ? "Not started" : STATUS[status].word;

/** The status in a chart: work that has not started is the quiet grey. */
export const statusFill = (status: StatusKey): string =>
  status === "none" ? tokens.colorNeutralStroke2 : statusColor(status);

const useStyles = makeStyles({
  band: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXXL,
    rowGap: tokens.spacingVerticalL,
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalM,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  donut: { flexShrink: 0, margin: 0 },
  counts: {
    display: "grid",
    gridTemplateColumns: "repeat(3, auto)",
    columnGap: tokens.spacingHorizontalXXXL,
    rowGap: tokens.spacingVerticalMNudge,
  },
  count: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  inline: {
    display: "inline-flex",
    verticalAlign: "middle",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    whiteSpace: "nowrap",
  },
  grow: { flexGrow: 1 },
  facts: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalXXXL, margin: 0 },
  fact: { display: "grid", rowGap: tokens.spacingVerticalXXS },
  factValue: { margin: 0, fontVariantNumeric: "tabular-nums" },
  line: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalMNudge,
    minHeight: ui.row.medium,
  },
});

export interface BandFact {
  label: string;
  value: ReactNode;
}

export const StatusBand = ({
  counts,
  total,
  facts,
}: {
  counts: readonly StatusCount[];
  /** Inside the donut: "132", "5/12". */
  total: string;
  facts: readonly BandFact[];
}): JSX.Element => {
  const styles = useStyles();
  const chartData = counts.map(({ status, count }) => ({
    legend: countWord(status),
    data: count,
    color: statusFill(status),
  }));
  return (
    <div className={styles.band}>
      {counts.length > 0 && (
        // A chart title would take its height out of the ring, so the figure carries the name.
        <figure
          aria-label="Status"
          className={styles.donut}
          style={{ width: ui.donut.size, height: ui.donut.size }}
        >
          <DonutChart
            data={{ chartData }}
            innerRadius={ui.donut.inner}
            width={ui.donut.size}
            height={ui.donut.size}
            valueInsideDonut={total}
            hideLegend
            hideLabels
          />
        </figure>
      )}
      <div className={styles.counts}>
        {counts.map(({ status, count }) => (
          <span key={status} className={styles.count}>
            <StatusIcon status={status} />
            <Body1>{count}</Body1>
            <Muted>{countWord(status)}</Muted>
          </span>
        ))}
      </div>
      {counts.length > 0 && <span className={styles.grow} />}
      <dl className={styles.facts}>
        {facts.map(({ label, value }) => (
          <div key={label} className={styles.fact}>
            <dt>
              <Muted>{label}</Muted>
            </dt>
            <dd className={styles.factValue}>
              <Subtitle2>{value}</Subtitle2>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

/** Outcomes in one table cell: a glyph and a count per status present. */
export const StatusCounts = ({ counts }: { counts: readonly StatusCount[] }): JSX.Element => {
  const styles = useStyles();
  return (
    <span className={styles.inline}>
      {counts.map(({ status, count }) => (
        <Tooltip key={status} content={`${count} ${countWord(status)}`} relationship="label">
          <span role="img" className={styles.count}>
            <StatusIcon status={status} />
            <Body1>{count}</Body1>
          </span>
        </Tooltip>
      ))}
    </span>
  );
};

/** One line of Needs attention: how many (on a scope), what happened, where, and what to do. */
export const AttentionLine = ({
  status,
  count,
  what,
  where,
  action,
}: {
  status: StatusKey;
  count?: number;
  /** After the count: "ended with an error"; alone, the whole sentence. */
  what: string;
  where?: string;
  action?: ReactNode;
}): JSX.Element | null => {
  const styles = useStyles();
  if (count === 0) return null;
  return (
    <div className={styles.line}>
      <StatusIcon status={status} />
      <Body1>
        {count !== undefined && <Body1Strong>{count} </Body1Strong>}
        {what}
      </Body1>
      {where && <Muted>{where}</Muted>}
      {action}
    </div>
  );
};
