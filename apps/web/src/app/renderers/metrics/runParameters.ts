/** What a set of runs varies: the parameters its charts colour, plot against and filter by. Pure. */

import {
  CHART_CATEGORY_PALETTE,
  type ChartMode,
  categoryColor,
  sequentialColor,
} from "@/lib/chart-tokens";
import { formatNumber, isIdentifierKey } from "@/lib/format";
import { DASH_PATTERNS } from "@/plugins/molplot/panel-data";

/** A run as the Metrics tabs group it. */
export interface ParameterRun {
  id: string;
  parameters: Record<string, unknown> | undefined;
}

const natural = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** A parameter's value as one text; null when it is not set. */
export const parameterText = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  return typeof value === "string" ? value : JSON.stringify(value);
};

const valuesOf = (runs: readonly ParameterRun[], key: string): string[] => [
  ...new Set(
    runs.flatMap((run) => {
      const text = parameterText(run.parameters?.[key]);
      return text === null ? [] : [text];
    }),
  ),
];

/** The values of one parameter among the runs, in natural order. */
export const parameterValues = (runs: readonly ParameterRun[], key: string): string[] =>
  valuesOf(runs, key).sort(natural);

/** Parameters whose value is not the same on every run (set on at least one), in natural order. */
export const varyingParameters = (runs: readonly ParameterRun[]): string[] => {
  const keys = new Set(runs.flatMap((run) => Object.keys(run.parameters ?? {})));
  return [...keys]
    .filter((key) => new Set(runs.map((run) => parameterText(run.parameters?.[key]))).size > 1)
    .sort(natural);
};

const isNumeric = (runs: readonly ParameterRun[], key: string): boolean =>
  runs.every((run) => {
    const value = run.parameters?.[key];
    return value === undefined || value === null || typeof value === "number";
  });

export interface PlotAxes {
  /** The numeric parameter results are drawn against; null when none varies. */
  x: string | null;
  /** The parameter that colours the lines; null when nothing is left to tell apart. */
  color: string | null;
}

/**
 * The axes a sweep reads best on: x is its most varied numeric parameter, colour
 * the next. Seeds and job ids name a repeat, so they are neither: runs that
 * differ only by them are repeats of one point.
 */
export const plotAxes = (runs: readonly ParameterRun[]): PlotAxes => {
  const choices = varyingParameters(runs).filter((key) => !isIdentifierKey(key));
  const count = (key: string): number => valuesOf(runs, key).length;
  const numeric = choices
    .filter((key) => isNumeric(runs, key))
    .sort((a, b) => count(b) - count(a) || natural(a, b));
  const x = numeric[0] ?? null;
  const rest = choices.filter((key) => key !== x);
  return { x, color: numeric[1] ?? rest[0] ?? null };
};

/** Fewer values than this set runs apart; they are no axis to sweep along. */
const SWEEP_VALUES = 3;

const isSweep = (runs: readonly ParameterRun[], key: string): boolean =>
  isNumeric(runs, key) && valuesOf(runs, key).length >= SWEEP_VALUES;

/** The colour that tells most runs apart: a second sweep or a name, else the sweep itself. */
export const sweepColor = (runs: readonly ParameterRun[]): string => {
  const { x, color } = plotAxes(runs);
  if (color && (!x || !isNumeric(runs, color) || isSweep(runs, color))) return color;
  return x ?? BY_RUN;
};

/** The x of the results when runs are coloured by `colorBy`: another sweep, when there is one. */
export const resultAxis = (runs: readonly ParameterRun[], colorBy: string): string | null => {
  const { x, color } = plotAxes(runs);
  return colorBy === x && color && isSweep(runs, color) ? color : x;
};

/** Runs one line may join: they differ only in x, what moves with x, and repeats. */
export interface ComparableRuns {
  /** What sets them apart from the other lines; empty when there is one line. */
  parameters: [key: string, value: unknown][];
  runIds: string[];
}

/** A parameter with its own value at every x is swept along with it, not held apart. */
const movesWith = (runs: readonly ParameterRun[], key: string, x: string): boolean => {
  const pairs = new Set(
    runs.map((run) =>
      JSON.stringify([parameterText(run.parameters?.[x]), parameterText(run.parameters?.[key])]),
    ),
  );
  return pairs.size === valuesOf(runs, x).length && pairs.size === valuesOf(runs, key).length;
};

/** The runs split so that no line drawn against `x` joins or averages unlike runs. */
export const comparableRuns = (runs: readonly ParameterRun[], x: string): ComparableRuns[] => {
  const keys = varyingParameters(runs).filter(
    (key) => key !== x && !isIdentifierKey(key) && !movesWith(runs, key, x),
  );
  const groups = new Map<string, ComparableRuns>();
  for (const run of runs) {
    const parameters = keys.map((key): [string, unknown] => [key, run.parameters?.[key]]);
    const id = JSON.stringify(parameters.map(([, value]) => parameterText(value)));
    groups.set(id, { parameters, runIds: [...(groups.get(id)?.runIds ?? []), run.id] });
  }
  // The largest first: it takes the solid line.
  return [...groups.entries()]
    .sort(([a, own], [b, other]) => other.runIds.length - own.runIds.length || natural(a, b))
    .map(([, group]) => group);
};

export interface ColorGroup {
  value: string;
  /** The value as a key prints it. */
  label: string;
  color: string;
  /** Line style past the palette: groups that share a colour never share a dash. */
  dash: number;
  runIds: string[];
}

/** Colour by this gives every run its own colour. */
export const BY_RUN = "run";

/**
 * One group per value of `colorBy`, in reading order. An ordered parameter
 * takes the sequential ramp, low to high; names take palette colours. A run
 * that lacks the parameter is grouped as "not set".
 */
export const colorGroups = (
  runs: readonly ParameterRun[],
  colorBy: string,
  mode: ChartMode,
): ColorGroup[] => {
  const members = new Map<string, string[]>();
  for (const run of runs) {
    const value =
      colorBy === BY_RUN ? run.id : (parameterText(run.parameters?.[colorBy]) ?? "not set");
    members.set(value, [...(members.get(value) ?? []), run.id]);
  }
  const ordered = colorBy !== BY_RUN && isNumeric(runs, colorBy);
  const values = [...members.keys()].sort((a, b) =>
    ordered && a !== "not set" && b !== "not set" ? Number(a) - Number(b) : natural(a, b),
  );
  const palette = CHART_CATEGORY_PALETTE[mode].length;
  return values.map((value, index) => ({
    value,
    label: ordered && value !== "not set" ? formatNumber(Number(value)) : value,
    color: ordered
      ? sequentialColor(values.length > 1 ? index / (values.length - 1) : 0.6, mode)
      : categoryColor(index, mode),
    dash: ordered ? 0 : Math.floor(index / palette) % DASH_PATTERNS.length,
    runIds: members.get(value) ?? [],
  }));
};

/**
 * The ids of at most `max` runs to draw, every group represented: groups take
 * turns, in their own order, until the budget is spent. Taking the first `max`
 * in list order could leave a whole value of the colour parameter off the
 * chart without a word.
 */
export const spreadAcrossGroups = (
  groups: readonly Pick<ColorGroup, "runIds">[],
  max: number,
): string[] => {
  const total = groups.reduce((sum, group) => sum + group.runIds.length, 0);
  if (total <= max) return groups.flatMap((group) => group.runIds);
  const longest = Math.max(...groups.map((group) => group.runIds.length));
  return Array.from({ length: longest }, (_, round) =>
    groups.flatMap((group) => group.runIds.slice(round, round + 1)),
  )
    .flat()
    .slice(0, max);
};

/** Runs narrowed to some values of one parameter; null shows all. */
export interface RunNarrowing {
  parameter: string;
  values: readonly string[];
}

export const narrowRuns = <T extends ParameterRun>(
  runs: readonly T[],
  narrowing: RunNarrowing | null,
): T[] =>
  narrowing === null
    ? [...runs]
    : runs.filter((run) => {
        const value = parameterText(run.parameters?.[narrowing.parameter]);
        return value !== null && narrowing.values.includes(value);
      });
