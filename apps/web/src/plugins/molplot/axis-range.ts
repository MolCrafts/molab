/**
 * The y range every series panel draws (run, experiment and project Metrics).
 *
 * The range follows the lines and the evaluation dots, never the ± sd bands or
 * error bars: a wide band is clipped at the plot edge instead of stretching the
 * axis (Foundations: "bands are clipped to the plot area"). On a line of 10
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
  /** An evaluation dot: always ranged, even inside the warm-up span. */
  dot?: boolean;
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

/** At most four round linear ticks inside [lo, hi]: 0.8, 1.0, 1.2. */
export const linearTicks = (lo: number, hi: number): number[] => {
  if (!(hi > lo)) return [];
  const raw = (hi - lo) / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  const ticks: number[] = [];
  for (let value = Math.ceil(lo / step) * step; value <= hi + step * 1e-9; value += step)
    ticks.push(Number(value.toPrecision(6)));
  return ticks;
};

/** The values that set the range: dots always, line points after the warm-up span. */
const rangedValues = (rows: readonly RangeRow[], log: boolean): number[] => {
  const usable = rows.filter((row) => Number.isFinite(row.y) && (!log || row.y > 0));
  if (usable.filter((row) => !row.dot).length < WARMUP_MIN_POINTS)
    return usable.map((row) => row.y);
  const xs = usable.map((row) => row.x).filter(Number.isFinite);
  if (xs.length === 0) return [];
  const x0 = Math.min(...xs);
  const cut = x0 + (Math.max(...xs) - x0) * WARMUP_SHARE;
  const settled = usable.filter((row) => row.dot || row.x > cut).map((row) => row.y);
  // A line that is all warm-up (two points) still gets a range.
  return settled.length > 0 ? settled : usable.map((row) => row.y);
};

/**
 * The y range a panel draws, padded; on a log axis the ticks are 1-2-5 per
 * decade, on a linear axis at most four round ticks with one decimal place
 * more than the step needs.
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
  const ticks = linearTicks(domain[0], domain[1]);
  if (ticks.length < 2) return { domain };
  const step = (ticks[1] as number) - (ticks[0] as number);
  const decimals = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
  return { domain, ticks, labels: `format(datum.value, '.${decimals}f')` };
};
