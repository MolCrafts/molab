import { VegaLiteView } from "@molcrafts/ui-vega-lite";
import { type JSX, useMemo } from "react";
import { useStatusColors } from "@/app/status/useStatusColors";
import { CHART_GROUPS, type ChartGroupId, type StatusCounts } from "@/app/status/vocabulary";
import { plot } from "@/lib/chart-tokens";
import type { ChartTheme } from "@/plugins/molplot/MolplotSpecChart";
import { type BarDatum, barSpec, statusBarSpec } from "./instruments";

export { useStatusColors };

/** One horizontal bar per occupied status. Height tracks the row count. */
export const StatusBarChart = ({
  counts,
  groups,
  label,
  height,
}: {
  counts: StatusCounts;
  groups?: readonly ChartGroupId[];
  label: string;
  /** Pixel height. Omit to size the chart from the number of status rows. */
  height?: number;
}): JSX.Element => {
  const colors = useStatusColors();
  const data = useMemo(() => {
    const occupied = CHART_GROUPS.filter(
      (group) => counts[group.id] > 0 && (!groups || groups.includes(group.id)),
    );
    return {
      statuses: occupied.map((group, index) => ({
        order: String(index).padStart(4, "0"),
        label: group.label,
        value: counts[group.id],
        color: colors[group.id],
        tooltip: `${group.label}: ${counts[group.id]}`,
      })),
    };
  }, [colors, counts, groups]);
  return (
    <VegaLiteView
      labelHidden
      spec={statusBarSpec}
      data={data}
      label={label}
      height={
        height ??
        Math.max(
          plot.instrument.minimum,
          data.statuses.length * plot.row.regular + plot.instrument.header,
        )
      }
    />
  );
};

/** Visible tick text. Repeated and blank labels stay distinct without showing the suffix. */
const axisLabel = (label: string, seen: Map<string, number>): string => {
  const count = seen.get(label) ?? 0;
  seen.set(label, count + 1);
  return count === 0 ? label : `${label}${"\u200b".repeat(count)}`;
};

export const BarInstrument = ({
  label,
  bars,
  className,
  height = plot.frame.short,
}: {
  label: string;
  bars: readonly BarDatum[];
  className?: string;
  height?: number;
}): JSX.Element => {
  const single = bars.length === 1;
  const spec = useMemo(() => (theme: ChartTheme) => barSpec(theme, single), [single]);
  const data = useMemo(() => {
    const seen = new Map<string, number>();
    return {
      bars: bars.map((bar, index) => ({
        order: String(index).padStart(4, "0"),
        axis: axisLabel(bar.label, seen),
        value: bar.value,
        tooltip: bar.tooltip,
      })),
    };
  }, [bars]);
  return (
    <VegaLiteView
      labelHidden
      spec={spec}
      data={data}
      label={label}
      height={height}
      className={className}
    />
  );
};
