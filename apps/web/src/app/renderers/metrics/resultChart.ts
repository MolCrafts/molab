/** A metric as results: one value per run, against the parameter the runs sweep. Pure. */

import { formatParameter } from "@/app/runs/runTitle";
import type { FigureSeries, PanelLine } from "@/plugins/molplot/figure-model";
import { type MetricAddress, metricId } from "@/plugins/molplot/metric-address";
import { DASH_PATTERNS } from "@/plugins/molplot/panel-data";
import { PALETTE } from "@/plugins/molplot/scalar-series";
import { chartOf, groupBy, type MetricChart, mean, resultSeries } from "./metricGroups";
import { BY_RUN, type ColorGroup, comparableRuns, parameterText } from "./runParameters";

export interface RunLine {
  /** Its run. */
  run: { id: string; label: string };
  series: FigureSeries;
}

export interface ResultOptions {
  /** The colour of each run, by the parameter `colorBy`. */
  colors: readonly ColorGroup[];
  colorBy: string;
  /** The parameter single values are drawn against; null when no number varies. */
  x: string | null;
  parametersOf: (runId: string) => Record<string, unknown> | undefined;
}

/** Each run's latest value of one metric against a parameter; repeats as mean ± sd. */
export const resultChart = (
  address: MetricAddress,
  entries: readonly RunLine[],
  options: ResultOptions,
): MetricChart | null => {
  const { x, colorBy, colors } = options;
  const byRun = [...groupBy(entries, (entry) => entry.run.id)].map(([id, own], index) => ({
    id,
    x: x ? options.parametersOf(id)?.[x] : index + 1,
    y: mean(own.map((entry) => entry.series.latest)),
  }));
  const unit = entries[0]?.series.unit ?? null;
  // Coloured by x itself, or by run, the colour repeats the axis: one line, one ink.
  const groups =
    colorBy === x || x === null || colorBy === BY_RUN
      ? [
          {
            value: "all",
            label: address.quantity,
            color: PALETTE[0] as string,
            dash: 0,
            runIds: byRun.map((item) => item.id),
          },
        ]
      : colors;
  const lines = groups.flatMap((group): PanelLine[] => {
    const own = byRun.filter(
      (item) =>
        group.runIds.includes(item.id) && typeof item.x === "number" && Number.isFinite(item.y),
    );
    const members = own.map(({ id }) => ({ id, parameters: options.parametersOf(id) }));
    const split = x
      ? comparableRuns(members, x)
      : [{ parameters: [], runIds: members.map(({ id }) => id) }];
    return split.map(({ parameters, runIds }, index): PanelLine => {
      const id = [group.value, ...(split.length > 1 ? [index] : [])].join("/");
      const apart = parameters.map(([key, value]) =>
        parameterText(value) === null ? `${key} not set` : formatParameter(key, value),
      );
      const named = groups === colors ? [`${colorBy} ${group.label}`, ...apart] : apart;
      return {
        id: `${metricId(address)}\u0000${id}`,
        label: named.join(" · ") || group.label,
        color: group.color,
        dash: (group.dash + index) % DASH_PATTERNS.length,
        series: resultSeries(
          id,
          address,
          unit,
          own.flatMap((item) =>
            runIds.includes(item.id) ? [{ x: Number(item.x), y: item.y }] : [],
          ),
        ),
        mark: "errdot",
      };
    });
  });
  return lines.length > 0 ? chartOf(metricId(address), address, lines, x ?? "run") : null;
};
