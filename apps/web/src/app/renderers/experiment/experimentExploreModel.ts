// ─────────────────────────────────────────────────────────────────────────────
// The experiment's Runs view as data for the shared Explore template, derived
// without React: one item per run, grouped by the first varying parameter and
// filterable by status and by every varying parameter; the colour each run has
// in the list and in the plots; the scalar results the runs report as points on
// a chosen parameter; and the panel state a Runs link (`status:failed`) opens.
// ─────────────────────────────────────────────────────────────────────────────

import {
  type ExploreFacet,
  type ExploreItem,
  type ExploreState,
  emptyExploreState,
} from "@/app/components/entity";
import { axisToken, type ParameterAxis } from "@/app/renderers/experiment/experimentRuns";
import { runLabel } from "@/app/runs/runTitle";
import {
  EXECUTION_STATUSES,
  normalizeStatus,
  STATUS,
  type StatusKey,
  toneColor,
} from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { CHART_SERIES_PALETTE } from "@/lib/chart-tokens";

export type ExploreRun = Pick<RunSummary, "id" | "name" | "title" | "status" | "parameters">;

export interface RunExploreItem extends ExploreItem {
  status: StatusKey;
}

export const STATUS_FACET = "status";

/** What a run that never set the grouping parameter is filed under. */
const UNSET = "unset";

const orderOn = (axis: ParameterAxis, token: string | undefined): number => {
  const index = axis.values.findIndex((value) => value.token === token);
  return index < 0 ? axis.values.length : index;
};

/** What the list is grouped by: the first varying parameter, else the status. */
export const groupLabelOf = (axes: readonly ParameterAxis[]): string =>
  axes[0]?.key ?? STATUS_FACET;

/**
 * One item per run, in sweep order (each varying parameter in turn), so the
 * groups and the rows inside them read along the axes.
 */
export const exploreItems = (
  runs: readonly ExploreRun[],
  axes: readonly ParameterAxis[],
): RunExploreItem[] => {
  const lead = axes[0];
  return runs
    .map((run): RunExploreItem => {
      const status = normalizeStatus(run.status);
      const facets: Record<string, string> = { [STATUS_FACET]: status };
      for (const axis of axes) {
        const token = axisToken(run, axis.key);
        if (token !== null) facets[axis.key] = token;
      }
      return {
        id: run.id,
        label: runLabel(run),
        group: lead ? (facets[lead.key] ?? UNSET) : STATUS[status].word,
        facets,
        status,
      };
    })
    .sort((left, right) => {
      for (const axis of axes) {
        const by = orderOn(axis, left.facets[axis.key]) - orderOn(axis, right.facets[axis.key]);
        if (by !== 0) return by;
      }
      return left.label.localeCompare(right.label, undefined, { numeric: true });
    });
};

/** The status facet (the statuses the runs have, in vocabulary order), then one per varying parameter. */
export const exploreFacets = (
  items: readonly RunExploreItem[],
  axes: readonly ParameterAxis[],
): ExploreFacet[] => {
  const present = new Set(items.map((item) => item.status));
  const order: readonly StatusKey[] = [...EXECUTION_STATUSES, "attention", "draft", "unknown"];
  return [
    {
      key: STATUS_FACET,
      label: "Status",
      values: order
        .filter((status) => present.has(status))
        .map((status) => ({
          value: status,
          label: STATUS[status].word,
          swatch: toneColor(STATUS[status].tone),
        })),
    },
    ...axes.map(
      (axis): ExploreFacet => ({
        key: axis.key,
        label: axis.key,
        mono: true,
        values: axis.values.map((value) => ({ value: value.token })),
      }),
    ),
  ];
};

/** `status:failed,interrupted seed:42 nve` → the keyed terms and the free text. */
const parseRunsFilter = (text: string): { terms: Map<string, string[]>; query: string } => {
  const terms = new Map<string, string[]>();
  const free: string[] = [];
  // A term runs to the next `key:`; its values may hold spaces ("2 fs").
  for (const part of text.trim().split(/\s+(?=[^\s:]+:)/)) {
    const cut = part.indexOf(":");
    if (cut <= 0) {
      if (part) free.push(part);
      continue;
    }
    const values = part
      .slice(cut + 1)
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (values.length > 0) terms.set(part.slice(0, cut), values);
  }
  return { terms, query: free.join(" ") };
};

/** A status value answers to its own key and to its chart group (`running` holds finalizing). */
const statusMatches = (value: string, wanted: readonly string[]): boolean => {
  const spec = STATUS[normalizeStatus(value)];
  return wanted.some((entry) => {
    const asked = entry.toLowerCase();
    return asked === spec.key || asked === spec.group;
  });
};

/**
 * The panel state a Runs link opens: every value of a named facet that the
 * link does not ask for is switched off. A term naming no facet is ignored;
 * words outside any term become the search text.
 */
export const exploreStateFromFilter = (
  filter: string,
  facets: readonly ExploreFacet[],
): ExploreState => {
  const { terms, query } = parseRunsFilter(filter);
  const excluded: Record<string, string[]> = {};
  for (const facet of facets) {
    const wanted = terms.get(facet.key);
    if (!wanted) continue;
    const off = facet.values
      .map((entry) => entry.value)
      .filter((value) =>
        facet.key === STATUS_FACET
          ? !statusMatches(value, wanted)
          : !wanted.some((entry) => entry.toLowerCase() === value.toLowerCase()),
      );
    if (off.length > 0) excluded[facet.key] = off;
  }
  return { ...emptyExploreState(), query, excluded };
};

/**
 * The colour of each run, in the list and in the plots: by its value on the
 * colour parameter, or one colour per run (cycling the palette) without one.
 * A run with no value on the colour parameter has none: the chart draws it quietly.
 */
export const runColors = (
  items: readonly RunExploreItem[],
  colorAxis: ParameterAxis | null,
): Map<string, string> => {
  const palette = CHART_SERIES_PALETTE;
  return new Map(
    items.flatMap((item, index): [string, string][] => {
      if (!colorAxis) return [[item.id, palette[index % palette.length] as string]];
      const at = colorAxis.values.findIndex((value) => value.token === item.facets[colorAxis.key]);
      return at < 0 ? [] : [[item.id, palette[at % palette.length] as string]];
    }),
  );
};

export type RunResults = ReadonlyMap<string, Readonly<Record<string, unknown>> | null>;

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** The scalar results the given runs report, in first-seen order. */
export const scalarMetrics = (items: readonly ExploreItem[], results: RunResults): string[] => {
  const seen: string[] = [];
  for (const item of items) {
    for (const [key, value] of Object.entries(results.get(item.id) ?? {})) {
      if (finite(value) && !seen.includes(key)) seen.push(key);
    }
  }
  return seen;
};

/** A type, not an interface: Vega's data rows need an index signature. */
export type ScalarPoint = {
  key: string;
  /** The run's value on the X parameter, as printed. */
  x: string;
  xOrder: number;
  y: number;
  /** The run's other varying values: points sharing them are one line. */
  series: string;
  /** The run's colour; null draws the point in the chart's quiet ink. */
  color: string | null;
  /** The line's colour when every point on it shares one; null draws it quietly. */
  lineColor: string | null;
  tip: string;
};

export interface ScalarPlot {
  metric: string;
  points: ScalarPoint[];
  /** The X positions, in order. */
  labels: string[];
  /** Plotted runs that did not report the metric (failed, still going) or have no X value. */
  missing: number;
}

/**
 * One scalar result of the given runs against the X parameter. Without an X
 * parameter (nothing varies) every run is its own position.
 */
export const scalarPlot = (
  items: readonly RunExploreItem[],
  results: RunResults,
  metric: string,
  xAxis: ParameterAxis | null,
  axes: readonly ParameterAxis[],
  colors: ReadonlyMap<string, string>,
): ScalarPlot => {
  const others = axes.filter((axis) => axis.key !== xAxis?.key);
  const labels = xAxis ? xAxis.values.map((value) => value.token) : items.map((item) => item.label);
  const drawn = items.flatMap((item, index) => {
    const y = results.get(item.id)?.[metric];
    const x = xAxis ? item.facets[xAxis.key] : item.label;
    if (!finite(y) || x === undefined) return [];
    return [
      {
        key: item.id,
        x,
        xOrder: xAxis ? labels.indexOf(x) : index,
        y,
        series: xAxis
          ? others.map((axis) => item.facets[axis.key] ?? UNSET).join(" · ") || "all runs"
          : item.id,
        color: colors.get(item.id) ?? null,
        tip: `${item.label} · ${metric} ${y.toPrecision(4)}`,
      },
    ];
  });
  const colorsOf = new Map<string, Set<string | null>>();
  for (const point of drawn) {
    colorsOf.set(point.series, (colorsOf.get(point.series) ?? new Set()).add(point.color));
  }
  return {
    metric,
    labels,
    missing: items.length - drawn.length,
    points: drawn.map((point) => ({
      ...point,
      lineColor: colorsOf.get(point.series)?.size === 1 ? point.color : null,
    })),
  };
};
