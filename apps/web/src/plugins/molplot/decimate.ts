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

interface Thinnable {
  key: string;
  x: number;
  y: number;
  dot?: boolean;
}

const thinLine = <T extends Thinnable>(line: T[], maxPerLine: number): T[] => {
  if (line.length <= maxPerLine) return line;
  const first = line[0] as T;
  const last = line[line.length - 1] as T;
  const x0 = first.x;
  const span = last.x - x0;
  if (!(span > 0)) return [first, last];
  const buckets = Math.max(1, Math.floor((maxPerLine - 2) / 2));
  const lows: (T | undefined)[] = new Array(buckets);
  const highs: (T | undefined)[] = new Array(buckets);
  for (let index = 1; index < line.length - 1; index += 1) {
    const row = line[index] as T;
    if (!Number.isFinite(row.y)) continue;
    const bucket = Math.min(buckets - 1, Math.floor(((row.x - x0) / span) * buckets));
    const low = lows[bucket];
    const high = highs[bucket];
    if (!low || row.y < low.y) lows[bucket] = row;
    if (!high || row.y > high.y) highs[bucket] = row;
  }
  const out: T[] = [first];
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const low = lows[bucket];
    const high = highs[bucket];
    if (!low || !high) continue;
    if (low === high) out.push(low);
    else if (low.x <= high.x) out.push(low, high);
    else out.push(high, low);
  }
  out.push(last);
  return out;
};

/** Tooltip targets per line: one every ~7 px across a plot. */
export const MAX_HITS_PER_LINE = 150;

/**
 * Every line's rows past the first `MAX_HITS_PER_LINE` evenly spaced ones get
 * `hit: false`, so the chart's invisible tooltip layer builds a few hundred
 * targets instead of one per drawn point. Dots stay targets.
 */
const markHits = <T extends Thinnable>(line: T[]): T[] => {
  if (line.length <= MAX_HITS_PER_LINE) return line;
  const every = line.length / MAX_HITS_PER_LINE;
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
export const decimateRows = <T extends Thinnable>(
  rows: readonly T[],
  maxPerLine: number = MAX_POINTS_PER_LINE,
): T[] => {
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
  let dense = false;
  for (const line of lines.values()) if (line.length > MAX_HITS_PER_LINE) dense = true;
  if (!dense) return rows as T[];
  const out: T[] = [];
  for (const line of lines.values()) out.push(...markHits(thinLine(line, maxPerLine)));
  out.push(...dots);
  return out;
};

/** Rows above which a chart draws to a canvas: one DOM node per mark stops being cheap. */
export const CANVAS_ROWS = 3000;
