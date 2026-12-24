/**
 * Turning molrs's parsers into the records a chart consumes.
 *
 * This is the *mapping*, kept apart from registration so it can be tested
 * without a plugin runtime. molrs owns the parsing; what lives here is the
 * decision about which column becomes which series, and how the viewer's
 * sampling policy is applied.
 */

import type { MetricReadRequest, MetricRecordSample } from "@/lib/contribution-types";
import type { ThermoTable } from "@/lib/molrs";

const STEP_COLUMN = "Step";

/**
 * Record types that are discrete events rather than samples on a curve.
 *
 * Each was written on purpose — a note, a config, an image — so there is no
 * resolution to reduce: thinning a gallery would
 * just lose images. Every other type is thinned like a scalar.
 */
const UNTHINNED_TYPES = new Set(["text", "json", "image_ref"]);

/** Series are emitted interleaved: each record type and key is a curve of its own. */
const seriesOf = (record: MetricRecordSample): string => `${record.t}\u0000${record.k}`;

/** The steps of each series that has more records than `max`, in written order. */
const longSeries = (
  records: readonly MetricRecordSample[],
  max: number,
): Map<string, { start: number; interval: number; last: MetricRecordSample }> => {
  const spans = new Map<
    string,
    { lo: number; hi: number; count: number; last: MetricRecordSample }
  >();
  for (const record of records) {
    if (typeof record.s !== "number" || UNTHINNED_TYPES.has(record.t)) continue;
    const span = spans.get(seriesOf(record));
    spans.set(seriesOf(record), {
      lo: Math.min(span?.lo ?? record.s, record.s),
      hi: Math.max(span?.hi ?? record.s, record.s),
      count: (span?.count ?? 0) + 1,
      last: record,
    });
  }
  return new Map(
    [...spans]
      .filter(([, { count, lo, hi }]) => count > max && hi > lo)
      .map(([key, { lo, hi, last }]) => [key, { start: lo, interval: (hi - lo) / max, last }]),
  );
};

/**
 * Each series thinned to the resolution the viewer asked for: its steps are cut
 * into `max` equal intervals and the first record written in each stays. In
 * steps, not rows, so a stretch written more often is not drawn denser.
 *
 * A record with no step is a one-off value and always stays; so does a series'
 * newest record: it is the reading a view reports and where the curve ends.
 */
const thinned = (records: MetricRecordSample[], max: number | undefined): MetricRecordSample[] => {
  if (max === undefined) return records;
  const long = longSeries(records, max);
  if (long.size === 0) return records;
  const lastKept = new Map<string, number>();
  return records.filter((record) => {
    const key = seriesOf(record);
    const series = long.get(key);
    if (!series || record.s === undefined) return true;
    const interval = Math.floor((record.s - series.start) / series.interval);
    if (lastKept.get(key) === interval && record !== series.last) return false;
    lastKept.set(key, interval);
    return true;
  });
};

const sliced = (
  records: MetricRecordSample[],
  request: MetricReadRequest,
): MetricRecordSample[] => {
  const kept = thinned(records, request.maxPoints);
  return request.limit === undefined ? kept : kept.slice(0, request.limit);
};

/**
 * Map LAMMPS thermo tables to metric records.
 *
 * One record per (row, non-step column): `Step` becomes each record's `s`,
 * never a series of its own. **Thermo rows carry no wall clock** — LAMMPS
 * records simulation steps, so no `w` is emitted; synthesizing one from
 * `Loop time` would be fabricated data.
 */
export const thermoRecords = (
  tables: ThermoTable[],
  request: MetricReadRequest,
  source: string,
): MetricRecordSample[] => {
  const wanted = request.keys && request.keys.length > 0 ? new Set(request.keys) : null;
  const records: MetricRecordSample[] = [];

  for (const table of tables) {
    const stepAt = table.columns.indexOf(STEP_COLUMN);
    for (const row of table.rows) {
      const step = stepAt >= 0 ? row[stepAt] : undefined;
      for (let position = 0; position < table.columns.length; position += 1) {
        if (position === stepAt) continue;
        const key = `lammps/${table.columns[position]}`;
        if (wanted && !wanted.has(key)) continue;
        const record: MetricRecordSample = {
          t: "scalar",
          k: key,
          ...(step === undefined ? {} : { s: step }),
          v: row[position],
          tags: { run_index: table.runIndex, wall_time_source: "read", source },
        };
        records.push(record);
      }
    }
  }
  return sliced(records, request);
};

/**
 * Read molab's own metrics WAL.
 *
 * It is already in record form, so there is nothing to map — but it gets no
 * special treatment for that: it arrives through the same contribution as
 * every other format.
 */
export const walRecords = (
  text: string,
  request: MetricReadRequest,
  source: string,
): MetricRecordSample[] => {
  const wanted = request.keys && request.keys.length > 0 ? new Set(request.keys) : null;
  const records: MetricRecordSample[] = [];

  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let record: MetricRecordSample;
    try {
      record = JSON.parse(trimmed) as MetricRecordSample;
    } catch {
      continue; // a torn last line of a live WAL is normal, not an error
    }
    if (typeof record?.k !== "string") continue;
    if (wanted && !wanted.has(record.k)) continue;
    record.tags = { source, ...(record.tags ?? {}) };
    records.push(record);
  }
  return sliced(records, request);
};
