/**
 * Product-owned scientific data colours (Foundations · Colour: three jobs,
 * never mixed). Single-series ink, system categories and the temperature ramp
 * never share a hue with each other or with status; status hues (green, red,
 * orange, greys) never colour a data series.
 *
 * Charts need concrete colour strings because canvas renderers cannot
 * reliably resolve CSS custom properties; centralizing them here keeps
 * feature components free of palette literals. Dark values are from
 * Foundations · Dark (checked against #292929; the dark content surface,
 * #1f1f1f, only raises their contrast).
 */

export type ChartMode = "light" | "dark";

/** The one colour of a single-series chart. */
export const CHART_INK: Record<ChartMode, string> = { light: "#0C5DA5", dark: "#4F9BE0" };

/** Neutral chart ink: a legend swatch that stands for every series ("eval ± sd"). */
export const CHART_NEUTRAL: Record<ChartMode, string> = { light: "#616161", dark: "#ADADAD" };

/**
 * Categories (systems, runs, files) in order. The first three are the
 * Foundations systems palette (dp5_n4, dp25_n4, dp25_n25); the rest extend it
 * without a status hue, for comparisons with more series.
 */
export const CHART_CATEGORY_PALETTE: Record<ChartMode, readonly string[]> = {
  light: ["#0C5DA5", "#A67C00", "#B5348E", "#4A4AB5", "#7A5230", "#3B6E8F"],
  dark: ["#4F9BE0", "#D9A92E", "#E36FBF", "#8F8FEF", "#C49A6C", "#7FB2D4"],
};

/** Light-theme categories, for callers that colour data outside a themed chart. */
export const CHART_SERIES_PALETTE = CHART_CATEGORY_PALETTE.light;

/** The colour of category `index` (cycling). */
export const categoryColor = (index: number, mode: ChartMode = "light"): string => {
  const palette = CHART_CATEGORY_PALETTE[mode];
  return palette[((index % palette.length) + palette.length) % palette.length] as string;
};

/**
 * The temperature ramp is absolute: a temperature keeps its colour in every
 * chart. Light runs cold-light to hot-dark; dark runs dim (cold) to bright
 * (hot), so cold stays closest to the background in both themes.
 */
export const TEMPERATURE_RAMP: Record<ChartMode, readonly { kelvin: number; color: string }[]> = {
  light: [
    { kelvin: 250, color: "#9A80BD" },
    { kelvin: 298, color: "#8064AA" },
    { kelvin: 333, color: "#6B4C9A" },
    { kelvin: 363, color: "#553A82" },
    { kelvin: 473, color: "#3B2462" },
  ],
  dark: [
    { kelvin: 250, color: "#8569B8" },
    { kelvin: 298, color: "#9F86CC" },
    { kelvin: 333, color: "#B9A6DD" },
    { kelvin: 363, color: "#D3C6EC" },
    { kelvin: 473, color: "#E9E1F6" },
  ],
};

const hex = (value: number): string => Math.round(value).toString(16).padStart(2, "0");
const channels = (color: string): [number, number, number] => [
  Number.parseInt(color.slice(1, 3), 16),
  Number.parseInt(color.slice(3, 5), 16),
  Number.parseInt(color.slice(5, 7), 16),
];

/**
 * A temperature's colour: the ramp's stop at that temperature, interpolated
 * between stops and clamped at the ends.
 */
export const temperatureColor = (kelvin: number, mode: ChartMode = "light"): string => {
  const ramp = TEMPERATURE_RAMP[mode];
  const first = ramp[0] as { kelvin: number; color: string };
  const last = ramp[ramp.length - 1] as { kelvin: number; color: string };
  if (!Number.isFinite(kelvin) || kelvin <= first.kelvin) return first.color;
  if (kelvin >= last.kelvin) return last.color;
  const upper = ramp.findIndex((stop) => stop.kelvin >= kelvin);
  const high = ramp[upper] as { kelvin: number; color: string };
  const low = ramp[upper - 1] as { kelvin: number; color: string };
  if (high.kelvin === kelvin) return high.color;
  const t = (kelvin - low.kelvin) / (high.kelvin - low.kelvin);
  const [a, b] = [channels(low.color), channels(high.color)];
  return `#${a.map((value, i) => hex(value + ((b[i] as number) - value) * t)).join("")}`.toUpperCase();
};

/**
 * Line style by rank within a chart (solid, long dash, short dash), so
 * neighbouring temperatures stay apart while each keeps its colour.
 */
export const RANK_DASHES: readonly (readonly number[])[] = [
  [1, 0],
  [6, 3],
  [2, 2],
];

export const rankDash = (rank: number): readonly number[] =>
  RANK_DASHES[
    ((rank % RANK_DASHES.length) + RANK_DASHES.length) % RANK_DASHES.length
  ] as readonly number[];

const LIGHT_TO_DARK = new Map<string, string>([
  [CHART_INK.light, CHART_INK.dark],
  ...CHART_CATEGORY_PALETTE.light.map((color, i): [string, string] => [
    color,
    CHART_CATEGORY_PALETTE.dark[i] as string,
  ]),
  ...TEMPERATURE_RAMP.light.map((stop, i): [string, string] => [
    stop.color,
    (TEMPERATURE_RAMP.dark[i] as { color: string }).color,
  ]),
]);

/**
 * A data colour chosen from a light palette, in the given theme: the same
 * job's dark counterpart (ink, category i, temperature stop). Other colours
 * pass through.
 */
export const dataColorFor = (color: string, mode: ChartMode): string =>
  mode === "dark" ? (LIGHT_TO_DARK.get(color.toUpperCase()) ?? color) : color;

/** Opacity of a ±sd band behind its line. */
export const BAND_OPACITY = 0.2;
