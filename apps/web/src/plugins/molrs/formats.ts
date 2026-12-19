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
 * Decides which samples survive the viewer's requested step resolution.
 *
 * Per series, because series are emitted interleaved and each must be thinned
 * on its own timeline. A sample with no step is always kept — it is a one-off
 * scalar, not a point on a curve. A series' newest sample is always kept as
 * well (`tail`): it is the reading a view reports ("step 75 001", the current
 * steps/s) and where the curve ends, and thinning must not move either back
 * to the last multiple of the interval.
 */
class StepGate {
  private readonly lastKept = new Map<string, number>();
  private readonly held = new Map<string, { step: number; record: MetricRecordSample }>();

  constructor(private readonly interval: number | undefined) {}

  keeps(key: string, step: number | undefined, record?: MetricRecordSample): boolean {
    if (!this.interval || this.interval <= 0 || step === undefined) {
      return true;
    }
    const previous = this.lastKept.get(key);
    if (previous !== undefined && step - previous < this.interval) {
      if (record) this.held.set(key, { step, record });
      return false;
    }
    this.lastKept.set(key, step);
    this.held.delete(key);
    return true;
  }

  /** Each series' newest sample the interval dropped, if it is newer than the last one kept. */
  tail(): MetricRecordSample[] {
    return [...this.held.entries()].flatMap(([key, { step, record }]) =>
      step > (this.lastKept.get(key) ?? Number.NEGATIVE_INFINITY) ? [record] : [],
    );
  }
}

/**
 * Map LAMMPS thermo tables to metric records.
 *
 * One record per (row, non-step column): `Step` becomes each record's `s`,
 * never a series of its own. **Thermo rows carry no wall clock** — LAMMPS
 * records simulation steps, so no `w` is emitted; synthesizing one from
 * `Loop time` would be fabricated data.
 *
 * A row is one sample of every column at once, so the stride is applied to
 * *rows*. Striding the flattened records would land on the same column every
 * time and drop the other curves entirely.
 */
export const thermoRecords = (
  tables: ThermoTable[],
  request: MetricReadRequest,
  source: string,
): MetricRecordSample[] => {
  const wanted = request.keys && request.keys.length > 0 ? new Set(request.keys) : null;
  const records: MetricRecordSample[] = [];
  const gate = new StepGate(request.stepInterval);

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
        if (!gate.keeps(key, step, record)) continue;
        records.push(record);
        if (request.limit !== undefined && records.length >= request.limit) {
          return records;
        }
      }
    }
  }
  return [...records, ...gate.tail()];
};

/**
 * Record types that are discrete events rather than samples on a curve.
 *
 * Each was written on purpose — a note, a config, an image — so there is no
 * resolution to reduce: thinning a gallery to "one image every 10 000 steps"
 * would just lose images. Every other type is thinned like a scalar.
 */
const UNTHINNED_TYPES = new Set(["text", "json", "image_ref"]);

/**
 * Read molab's own metrics WAL.
 *
 * It is already in record form, so there is nothing to map — but it gets no
 * special treatment for that: it arrives through the same contribution as
 * every other format.
 *
 * Series interleave line by line, so the stride is counted **per series** —
 * per record type *and* key, so a scalar `rdf` being thinned never drops a
 * histogram or an image that shares its name. Striding the file would keep one
 * key and drop the rest.
 */
export const walRecords = (
  text: string,
  request: MetricReadRequest,
  source: string,
): MetricRecordSample[] => {
  const wanted = request.keys && request.keys.length > 0 ? new Set(request.keys) : null;
  const gate = new StepGate(request.stepInterval);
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
    const step = typeof record.s === "number" ? record.s : undefined;
    record.tags = { source, ...(record.tags ?? {}) };
    if (
      !UNTHINNED_TYPES.has(record.t) &&
      !gate.keeps(`${record.t}\u0000${record.k}`, step, record)
    ) {
      continue;
    }
    records.push(record);
    if (request.limit !== undefined && records.length >= request.limit) return records;
  }
  return [...records, ...gate.tail()];
};
