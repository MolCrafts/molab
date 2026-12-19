import { makeStyles, mergeClasses, Tooltip, tokens } from "@fluentui/react-components";
/**
 * The legend, drawn in HTML rather than inside the canvas.
 *
 * Vega renders its legend into the plot: it competes with the curves for
 * width, it truncates a label at a pixel budget with no way to see the rest,
 * and it lays entries out however it likes. That is bearable for `loss` and
 * `energy`; a cross-run comparison labels its series with run ancestry —
 * `peo-polar/n-series/n=8` — where the clipped half is exactly the half that
 * tells two runs apart.
 *
 * Out here the label can be truncated *and* recoverable: the full name is one
 * hover away, and a legend long enough to crowd the plot scrolls in its own
 * column instead of squeezing it.
 *
 * A legend is read down, not across — one label per line, swatches aligned in
 * a single column — so both placements are vertical. `right` gives it a strip
 * of its own, which is what a wide surface can afford; `overlay` floats it in
 * the plot's top-right corner, for a chart small enough that a strip would
 * cost more than the corner it covers.
 *
 * One entry per *label*, not per series. Colour follows the group — every seed
 * of one experiment is one colour and one legend row — so the count of series
 * behind a row is what says "five runs", and repeating the row five times
 * would say nothing.
 */

import type { JSX } from "react";
import { CHART_SERIES_PALETTE } from "@/lib/chart-tokens";

const useLayoutStyles = makeStyles({
  right: {
    minHeight: 0,
    width: "192px",
    flexShrink: 0,
    borderLeft: `1px solid ${tokens.colorNeutralStroke2}`,
    padding: tokens.spacingHorizontalM,
  },
  overlay: {
    position: "absolute",
    top: "8px",
    right: "8px",
    zIndex: 10,
    maxHeight: "calc(100% - 16px)",
    maxWidth: "45%",
    borderRadius: tokens.borderRadiusMedium,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalS,
  },
  series: {
    display: "flex",
    maxHeight: "100%",
    flexDirection: "column",
    gap: "4px",
    overflowY: "auto",
  },
  li: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  detail: {
    height: "2px",
    width: "12px",
    flex: "none",
    borderRadius: tokens.borderRadiusCircular,
  },
  identifier: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  chartLegendIdentifier: {
    flex: "none",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: "color-mix(in oklab, var(--colorNeutralForeground2) 70%, transparent)",
    fontVariantNumeric: "tabular-nums",
  },
});

/** As much of a series as a legend needs; matches molplot's `LineSeriesConfig`. */
export interface LegendSeries {
  id: string;
  label?: string;
  color?: string;
}

export interface LegendEntry {
  label: string;
  color: string;
  /** How many series share this label — the runs behind one colour. */
  count: number;
}

/**
 * One entry per distinct label, in the order the series were built.
 *
 * The first series of a label owns its colour, which is what the chart draws;
 * a series with no colour falls back to the palette by entry position, so a
 * legend never renders a swatch the plot does not have.
 */
export const legendEntries = (
  series: readonly LegendSeries[],
  palette: readonly string[] = CHART_SERIES_PALETTE,
): LegendEntry[] => {
  const byLabel = new Map<string, LegendEntry>();
  for (const item of series) {
    const label = item.label ?? item.id;
    const seen = byLabel.get(label);
    if (seen) {
      seen.count += 1;
      continue;
    }
    byLabel.set(label, {
      label,
      color: item.color ?? palette[byLabel.size % palette.length],
      count: 1,
    });
  }
  return Array.from(byLabel.values());
};

/**
 * `right` needs a row-direction parent; `overlay` needs a positioned one
 * (the plot's own box), and covers the corner of the plot rather than
 * taking width from it.
 */
export type ChartLegendPlacement = "right" | "overlay";

export interface ChartLegendProps {
  series: readonly LegendSeries[];
  placement?: ChartLegendPlacement;
  /**
   * Hidden below this many entries. One row naming what the title and the y
   * axis already name is noise, so a single-series chart gets no legend.
   */
  minEntries?: number;
  className?: string;
}

export const ChartLegend = ({
  series,
  placement = "right",
  minEntries = 2,
  className,
}: ChartLegendProps): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const entries = legendEntries(series);
  if (entries.length < minEntries) return null;

  return (
    <ul
      aria-label="Series"
      className={mergeClasses(layoutStyles.series, layoutStyles[placement], className)}
    >
      {entries.map((entry) => (
        <li key={entry.label} className={layoutStyles.li}>
          {/* A stroke, not a dot: the mark it stands for is a line. */}
          <span
            aria-hidden
            className={layoutStyles.detail}
            style={{ backgroundColor: entry.color }}
          />
          <Tooltip content={entry.label} relationship="description">
            <span className={layoutStyles.identifier}>{entry.label}</span>
          </Tooltip>
          {entry.count > 1 && (
            <span className={layoutStyles.chartLegendIdentifier}>×{entry.count}</span>
          )}
        </li>
      ))}
    </ul>
  );
};
