/**
 * Thin chart rows to what a plot can show.
 *
 * A panel is about 500 to 1100 px wide, so a line of 2000 points draws
 * several points per pixel column: the same picture at many times the cost.
 * Thirty such lines were 60 000 marks per chart and froze the page for
 * seconds. Each line keeps at most `maxPerLine` points by min/max bucketing:
 * the line's x range is cut into `maxPerLine / 2` buckets, and each bucket
 * keeps its lowest and highest point in x order. Spikes and dips survive; the
 * first and last point of every line are always kept. Evaluation dots
 * (`dot: true`) are measurements and are never dropped.
 */

/** Points per line a panel draws at most: two per bucket, ~300 buckets per plot width. */
export const MAX_POINTS_PER_LINE = 600;
/** Points per chart at most: many lines share it, down to `MIN_POINTS_PER_LINE` each. */
export const MAX_POINTS_PER_CHART = 12_000;
export const MIN_POINTS_PER_LINE = 80;

interface Thinnable {
  key: string;
  x: number;
  y: number;
  dot?: boolean;
}

/**
 * The indices of the points to draw, in x order: at most `max` of them, by
 * min/max bucketing over x. Points with no finite x are dropped (they have no
 * place on the axis); out-of-order points (a restart that re-wrote steps) are
 * ordered first, so the first and last kept are the line's ends. Works on
 * plain arrays so a caller can choose before it builds a row per point.
 */
export const keepIndices = (
  xs: readonly number[],
  ys: readonly number[],
  max: number,
): number[] => {
  const order: number[] = [];
  let sorted = true;
  for (let index = 0; index < xs.length; index += 1) {
    const x = xs[index] as number;
    if (!Number.isFinite(x)) continue;
    if (order.length > 0 && x < (xs[order[order.length - 1] as number] as number)) sorted = false;
    order.push(index);
  }
  if (!sorted) order.sort((left, right) => (xs[left] as number) - (xs[right] as number));
  if (order.length <= max) return order;
  const first = order[0] as number;
  const last = order[order.length - 1] as number;
  const x0 = xs[first] as number;
  const span = (xs[last] as number) - x0;
  if (!(span > 0)) return [first, last];
  const buckets = Math.max(1, Math.floor((max - 2) / 2));
  const lows = new Int32Array(buckets).fill(-1);
  const highs = new Int32Array(buckets).fill(-1);
  for (let k = 1; k < order.length - 1; k += 1) {
    const index = order[k] as number;
    const y = ys[index] as number;
    if (!Number.isFinite(y)) continue;
    const bucket = Math.min(
      buckets - 1,
      Math.floor((((xs[index] as number) - x0) / span) * buckets),
    );
    const low = lows[bucket] as number;
    const high = highs[bucket] as number;
    if (low < 0 || y < (ys[low] as number)) lows[bucket] = index;
    if (high < 0 || y > (ys[high] as number)) highs[bucket] = index;
  }
  const out: number[] = [first];
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const low = lows[bucket] as number;
    const high = highs[bucket] as number;
    if (low < 0 || high < 0) continue;
    if (low === high) out.push(low);
    else if ((xs[low] as number) <= (xs[high] as number)) out.push(low, high);
    else out.push(high, low);
  }
  out.push(last);
  return out;
};

const thinLine = <T extends Thinnable>(line: T[], maxPerLine: number): T[] =>
  keepIndices(
    line.map((row) => row.x),
    line.map((row) => row.y),
    maxPerLine,
  ).map((index) => line[index] as T);

/** Points per line when `lines` share one chart. */
export const perLineBudget = (lines: number): number =>
  Math.max(
    MIN_POINTS_PER_LINE,
    Math.min(MAX_POINTS_PER_LINE, Math.floor(MAX_POINTS_PER_CHART / Math.max(1, lines))),
  );

/** Tooltip targets per line for a line budget: a quarter of the points, 20 to 150. */
export const hitBudget = (perLine: number): number =>
  Math.max(20, Math.min(MAX_HITS_PER_LINE, Math.floor(perLine / 4)));

/** Tooltip targets per line: one every ~7 px across a plot. */
export const MAX_HITS_PER_LINE = 150;

/**
 * Every line's rows past the first `MAX_HITS_PER_LINE` evenly spaced ones get
 * `hit: false`, so the chart's invisible tooltip layer builds a few hundred
 * targets instead of one per drawn point. Dots stay targets.
 */
export const markHits = <T extends Thinnable>(line: T[], maxHits: number): T[] => {
  if (line.length <= maxHits) return line;
  const every = line.length / maxHits;
  let next = 0;
  return line.map((row, index) => {
    if (index >= next || index === line.length - 1) {
      next += every;
      return row;
    }
    return { ...row, hit: false };
  });
};

/** `rows` with every line thinned to `maxPerLine` points; dots and line order kept. */
export const decimateRows = <T extends Thinnable>(rows: readonly T[], maxPerLine?: number): T[] => {
  const lines = new Map<string, T[]>();
  const dots: T[] = [];
  for (const row of rows) {
    if (row.dot) {
      dots.push(row);
      continue;
    }
    const line = lines.get(row.key);
    if (line) line.push(row);
    else lines.set(row.key, [row]);
  }
  // Many lines share one chart's budget: 300 runs draw 80 points each, not 600.
  const share = Math.floor(MAX_POINTS_PER_CHART / Math.max(1, lines.size));
  const perLine = maxPerLine ?? Math.max(MIN_POINTS_PER_LINE, Math.min(MAX_POINTS_PER_LINE, share));
  const hits = Math.max(20, Math.min(MAX_HITS_PER_LINE, Math.floor(perLine / 4)));
  let dense = false;
  for (const line of lines.values()) if (line.length > hits) dense = true;
  if (!dense) return rows as T[];
  const out: T[] = [];
  for (const line of lines.values()) out.push(...markHits(thinLine(line, perLine), hits));
  out.push(...dots);
  return out;
};

/** Rows above which a chart draws to a canvas: one DOM node per mark stops being cheap. */
export const CANVAS_ROWS = 3000;
