import { makeStyles, mergeClasses, Tooltip, tokens } from "@fluentui/react-components";
import { plot } from "@/lib/chart-tokens";
import { ui } from "@/lib/ui-tokens";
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
 * a single column — so both placements are vertical. `overlay` (the default,
 * Foundations · Charts) sits inside the plot, top-right; `right` gives it a
 * strip of its own on a surface wide enough to afford one.
 *
 * A legend never lies: a series with nothing drawn (`present: false`) is not
 * listed, and the swatch is the mark the plot draws — a line (with its dash),
 * a line on its ± sd band, or a dot with an error bar.
 *
 * One entry per *label*, not per series. Colour follows the group — every seed
 * of one experiment is one colour and one legend row — so the count of series
 * behind a row is what says "five runs", and repeating the row five times
 * would say nothing.
 */

import type { JSX } from "react";
import { BAND_OPACITY, CHART_SERIES_PALETTE } from "@/lib/chart-tokens";

const useLayoutStyles = makeStyles({
  right: {
    minHeight: 0,
    width: ui.column.description,
    flexShrink: 0,
    borderLeft: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
    padding: tokens.spacingHorizontalM,
  },
  overlay: {
    position: "absolute",
    top: tokens.spacingVerticalXS,
    right: tokens.spacingHorizontalS,
    zIndex: 1,
    maxHeight: `calc(100% - ${tokens.spacingVerticalL})`,
    maxWidth: ui.ratio.legend,
    margin: 0,
    paddingBlock: tokens.spacingVerticalXXS,
    paddingInline: tokens.spacingHorizontalXS,
    listStyle: "none",
    pointerEvents: "none",
    // A quiet wash keeps the labels legible over a curve without a box around them.
    backgroundColor: `color-mix(in srgb, ${tokens.colorNeutralBackground1} ${ui.ratio.strong}, transparent)`,
  },
  series: {
    display: "flex",
    maxHeight: "100%",
    flexDirection: "column",
    gap: tokens.spacingHorizontalXS,
    overflowY: "auto",
  },
  /** One row in a toolbar or beside a title, in place of a strip. */
  inline: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    minWidth: 0,
    margin: 0,
    padding: 0,
    listStyle: "none",
    overflow: "hidden",
  },
  li: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  swatch: { flex: "none", display: "block" },
  identifier: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    pointerEvents: "auto",
  },
  chartLegendIdentifier: {
    flex: "none",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
    fontVariantNumeric: "tabular-nums",
  },
});

/** As much of a series as a legend needs; matches molplot's `LineSeriesConfig`. */
/** The mark a legend swatch stands for. */
export type LegendMark = "line" | "band" | "errdot";

export interface LegendSeries {
  id: string;
  label?: string;
  color?: string;
  /** Defaults to "line". */
  mark?: LegendMark;
  /** Dash pattern index into the chart's patterns; 0 is solid. */
  dash?: number;
  /** False when the series has nothing in the plot: it is then left out. */
  present?: boolean;
}

export interface LegendEntry {
  label: string;
  color: string;
  mark: LegendMark;
  dash: number;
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
    if (item.present === false) continue;
    const label = item.label ?? item.id;
    const seen = byLabel.get(label);
    if (seen) {
      seen.count += 1;
      continue;
    }
    byLabel.set(label, {
      label,
      color: item.color ?? (palette[byLabel.size % palette.length] as string),
      mark: item.mark ?? "line",
      dash: item.dash ?? 0,
      count: 1,
    });
  }
  return Array.from(byLabel.values());
};

/**
 * `right` needs a row-direction parent; `overlay` needs a positioned one
 * (the plot's own box), and covers the corner of the plot rather than
 * taking width from it. `inline` is one row, for a toolbar or a chart's title.
 */
export type ChartLegendPlacement = "right" | "overlay" | "inline";

export interface ChartLegendProps {
  series: readonly LegendSeries[];
  placement?: ChartLegendPlacement;
  /**
   * Hidden below this many entries. Pass 1 when the one entry names a mark
   * ("eval ± sd"); keep 2 when it would only repeat the title.
   */
  minEntries?: number;
  className?: string;
}

const DASHES = plot.seriesDashes.map((dash, index) => (index ? dash.join(" ") : ""));

/** The swatch: the mark itself, 16 × 10, in the series colour. */
const Swatch = ({ entry, className }: { entry: LegendEntry; className: string }) => (
  <svg
    aria-hidden
    width={plot.swatch.width}
    height={plot.swatch.height}
    viewBox="0 0 16 10"
    className={className}
  >
    {entry.mark === "band" ? (
      <rect
        x="0"
        y="2"
        width={plot.swatch.width}
        height={plot.swatch.band}
        fill={entry.color}
        opacity={BAND_OPACITY}
      />
    ) : null}
    {entry.mark === "errdot" ? (
      <>
        <line x1="8" y1="0.5" x2="8" y2="9.5" stroke={entry.color} strokeWidth={plot.line.thin} />
        <circle cx="8" cy="5" r={plot.swatch.radius} fill={entry.color} />
      </>
    ) : (
      <line
        x1="0"
        y1="5"
        x2="16"
        y2="5"
        stroke={entry.color}
        strokeWidth={plot.line.strong}
        strokeDasharray={DASHES[entry.dash % DASHES.length] || undefined}
      />
    )}
  </svg>
);

export const ChartLegend = ({
  series,
  placement = "overlay",
  minEntries = 2,
  className,
}: ChartLegendProps): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const entries = legendEntries(series);
  if (entries.length < minEntries) return null;
  const spread = placement === "inline" ? undefined : layoutStyles.series;

  return (
    <ul aria-label="Series" className={mergeClasses(spread, layoutStyles[placement], className)}>
      {entries.map((entry) => (
        <li key={entry.label} className={layoutStyles.li}>
          <Swatch entry={entry} className={layoutStyles.swatch} />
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
