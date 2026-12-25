import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";
// ─────────────────────────────────────────────────────────────────────────────
// Symbols instead of sentences. A tally is an icon and a number; the words a
// sentence would have said live in its hover title and accessible name, so the
// page reads at a glance and still says everything to a screen reader.
// Status uses the status icon set (shape + colour), never colour alone.
// ─────────────────────────────────────────────────────────────────────────────

import type { FluentIcon } from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";

import { CHART_GROUPS, type ChartGroupId, type StatusCounts } from "@/app/status/vocabulary";

const useLayoutStyles = makeStyles({
  row: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontVariantNumeric: "tabular-nums",
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flexShrink: "0",
    opacity: ui.opacity.muted,
  },
  statusTallyRow: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
  statusTalliesRow: {
    display: "inline-flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  statusKey: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
  },
  li: {
    display: "inline-flex",
  },
});

const labelOf = (id: ChartGroupId): string =>
  CHART_GROUPS.find((group) => group.id === id)?.label ?? id;

/** An icon and a value; `label` is the sentence, shown on hover and read aloud. */
export const Tally = ({
  icon: Icon,
  value,
  label,
  className,
}: {
  icon: FluentIcon;
  value: ReactNode;
  label: string;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={mergeClasses(layoutStyles.row, className)}
    >
      <Icon aria-hidden className={layoutStyles.icon} />
      <span aria-hidden>{value}</span>
    </span>
  );
};

/** One status icon and its count. */
export const StatusTally = ({
  status,
  count,
  unit,
  className,
}: {
  status: ChartGroupId;
  count: number;
  /** Plural noun for the hover title: "executions". */
  unit: string;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span
      role="img"
      aria-label={`${count} ${labelOf(status).toLowerCase()} ${unit}`}
      title={`${labelOf(status)}: ${count} ${unit}`}
      className={mergeClasses(layoutStyles.statusTallyRow, className)}
    >
      <StatusIcon status={status} />
      <span aria-hidden>{count}</span>
    </span>
  );
};

/** A row of status tallies; zero counts are dropped unless `keepZero`. */
export const StatusTallies = ({
  counts,
  statuses,
  unit,
  keepZero = false,
  className,
}: {
  counts: StatusCounts;
  statuses: readonly ChartGroupId[];
  unit: string;
  keepZero?: boolean;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span className={mergeClasses(layoutStyles.statusTalliesRow, className)}>
      {statuses
        .filter((status) => keepZero || counts[status] > 0)
        .map((status) => (
          <StatusTally key={status} status={status} count={counts[status]} unit={unit} />
        ))}
    </span>
  );
};

/** The status key as icons; each names itself on hover. */
export const StatusGlyphLegend = ({ className }: { className?: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ul aria-label="Status key" className={mergeClasses(layoutStyles.statusKey, className)}>
      {CHART_GROUPS.map((group) => (
        <li key={group.id} title={group.label} className={layoutStyles.li}>
          <StatusIcon status={group.id} />
        </li>
      ))}
    </ul>
  );
};
