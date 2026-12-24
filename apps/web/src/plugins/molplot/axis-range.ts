/**
 * The y range every series panel draws (run, experiment and project Metrics).
 *
 * The range follows the lines, the measured dots and the dots' error bars, never
 * a line's ± sd band: a wide band is clipped at the plot edge instead of
 * stretching the axis (Foundations: "bands are clipped to the plot area"), but
 * an error bar cut short would misstate its measurement. On a line of 10
 * points or more, the first 2 % of its step range is a warm-up transient (a
 * training loss starts orders of magnitude above where it settles); it is
 * drawn, clipped at the top, but does not set the range, so the curve fills
 * the plot.
 */

/** Share of the x span treated as warm-up: drawn, clipped, not ranged. */
export const WARMUP_SHARE = 0.02;
/** A line shorter than this has no warm-up to skip: every point sets the range. */
export const WARMUP_MIN_POINTS = 10;

export interface RangeRow {
  x: number;
  y: number;
  /** A measurement: always ranged with its error bar, even inside the warm-up span. */
  dot?: boolean;
  /** Ends of the ± sd: an error bar on a dot, a band on a line. */
  lo?: number | null;
  hi?: number | null;
}

/** Log ticks at 1, 2 and 5 per decade inside [lo, hi]: 100, 200, 500, 1k, 2k. */
export const logTicks = (lo: number, hi: number): number[] => {
  if (!(lo > 0) || !(hi > lo)) return [];
  const ticks: number[] = [];
  for (let exp = Math.floor(Math.log10(lo)); exp <= Math.ceil(Math.log10(hi)); exp += 1) {
    for (const mantissa of [1, 2, 5]) {
      const value = mantissa * 10 ** exp;
      if (value >= lo && value <= hi) ticks.push(Number(value.toPrecision(3)));
    }
  }
  // Many decades: the decades alone.
  return ticks.length > 6 ? ticks.filter((value) => Number.isInteger(Math.log10(value))) : ticks;
};

/** A round step that puts two to four ticks on a span, and the decimal places it needs (< 0 above 10). */
const linearStep = (span: number, intervals: number): { step: number; places: number } => {
  const raw = span / intervals;
  const exponent = Math.floor(Math.log10(raw));
  const mantissa = [1, 2, 2.5, 5, 10].find((m) => m * 10 ** exponent >= raw * (1 - 1e-9)) ?? 10;
  return {
    step: mantissa * 10 ** exponent,
    places: -exponent + (mantissa === 2.5 ? 1 : mantissa === 10 ? -1 : 0),
  };
};

const linearAxis = (lo: number, hi: number): { ticks: number[]; places: number } => {
  if (!(hi > lo)) return { ticks: [], places: 0 };
  for (const intervals of [3, 4, 6]) {
    const { step, places } = linearStep(hi - lo, intervals);
    const first = Math.ceil(lo / step - 1e-9);
    const count = Math.floor(hi / step + 1e-9) - first + 1;
    if (count < 2) continue;
    // From the step's multiples, at the step's precision: no drift, no two ticks alike.
    const digits = Math.min(20, Math.max(0, places));
    const ticks = Array.from({ length: count }, (_, i) =>
      Number(((first + i) * step).toFixed(digits)),
    );
    return { ticks, places };
  }
  return { ticks: [], places: 0 };
};

/** Two to four round linear ticks inside [lo, hi]: 0.8, 1.0, 1.2. */
export const linearTicks = (lo: number, hi: number): number[] => linearAxis(lo, hi).ticks;

const PREFIXES = ["", "k", "M", "G", "T"] as const;

/**
 * One format for a whole linear axis: every tick with the decimals its step
 * needs (0, 2.5, 5 → "0.0", "2.5", "5.0"), five digits or more under one SI
 * prefix ("20k", "22k"), very small or very large values as exponents.
 */
const linearLabels = (ticks: readonly number[], places: number): string => {
  const top = Math.max(...ticks.map(Math.abs));
  const power = top >= 10_000 ? Math.floor(Math.log10(top) / 3) : 0;
  const prefix = PREFIXES[power];
  if (prefix === undefined || top < 1e-3) return "format(datum.value, '~e')";
  const decimals = Math.max(0, places + 3 * power);
  if (power === 0) return `format(datum.value, '.${decimals}f')`;
  return `datum.value === 0 ? '0' : format(datum.value / 1e${3 * power}, '.${decimals}f') + '${prefix}'`;
};

/** A dot reaches as far as its error bar; a line is its own value. */
const reach = (row: RangeRow, log: boolean): number[] => {
  if (!row.dot || typeof row.lo !== "number" || typeof row.hi !== "number") return [row.y];
  return [row.lo, row.y, row.hi].filter((value) => !log || value > 0);
};

/** The values that set the range: dots always, line points after the warm-up span. */
const rangedValues = (rows: readonly RangeRow[], log: boolean): number[] => {
  const usable = rows.filter((row) => Number.isFinite(row.y) && (!log || row.y > 0));
  // Distinct x, not rows: ten short lines on one panel have no warm-up either.
  if (new Set(usable.filter((row) => !row.dot).map((row) => row.x)).size < WARMUP_MIN_POINTS)
    return usable.flatMap((row) => reach(row, log));
  const xs = usable.map((row) => row.x).filter(Number.isFinite);
  if (xs.length === 0) return [];
  const x0 = Math.min(...xs);
  const cut = x0 + (Math.max(...xs) - x0) * WARMUP_SHARE;
  const settled = usable.filter((row) => row.dot || row.x > cut).flatMap((row) => reach(row, log));
  // A line that is all warm-up (two points) still gets a range.
  return settled.length > 0 ? settled : usable.map((row) => row.y);
};

/**
 * The y range a panel draws, padded; on a log axis the ticks are 1-2-5 per
 * decade, on a linear axis two to four round ticks with the decimals their step
 * needs.
 */
export const yRange = (
  rows: readonly RangeRow[],
  log: boolean,
): { domain: [number, number]; ticks?: number[]; labels?: string } | null => {
  const ys = rangedValues(rows, log);
  if (ys.length === 0) return null;
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  if (log) {
    const domain: [number, number] = [lo / 1.25, hi * 1.25];
    const ticks = logTicks(domain[0], domain[1]);
    return ticks.length >= 2 ? { domain, ticks } : { domain };
  }
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
  const domain: [number, number] = [lo - pad, hi + pad];
  const { ticks, places } = linearAxis(domain[0], domain[1]);
  return ticks.length < 2 ? { domain } : { domain, ticks, labels: linearLabels(ticks, places) };
};
