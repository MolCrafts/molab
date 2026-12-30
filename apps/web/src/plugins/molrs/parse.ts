/**
 * The molrs readers' parsing, the same code on and off the page.
 *
 * `parse-pool.ts` runs it in Web Workers so a page reading thirty solver logs
 * stays responsive; where workers are unavailable it runs here, on the main
 * thread. Either way the reader interface is unchanged: one
 * `MetricReaderContribution.read` per format.
 */

import type { MetricReadRequest, MetricRecordSample } from "@/lib/contribution-types";
import { readLammpsLogThermo, type ThermoTable } from "@/lib/molrs";
import { thermoRecords, walRecords } from "./formats";

export type ParseKind = "lammps_log" | "mlp_jsonl";

export interface ParseJob {
  kind: ParseKind;
  path: string;
  text: string;
  revision?: number | string;
  request: MetricReadRequest;
}

/**
 * FNV-1a over the whole text: a path is attempt-relative, so two runs' logs at
 * `out/cool/log.lammps` of the same size would share a key built from path and
 * size alone, and one run would be drawn with the other's numbers.
 */
export const textDigest = (text: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
};

/** Parsed tables per file, so a stride change re-slices instead of re-parsing. */
const TABLES_KEPT = 2;
const tables = new Map<string, ThermoTable[]>();

const lammpsTables = async (job: ParseJob): Promise<ThermoTable[]> => {
  const key = `${job.path}@${job.revision ?? job.text.length}#${textDigest(job.text)}`;
  const hit = tables.get(key);
  if (hit) {
    // Most recent last: the map's order is its eviction order.
    tables.delete(key);
    tables.set(key, hit);
    return hit;
  }
  const parsed = await readLammpsLogThermo(job.text);
  tables.set(key, parsed);
  // These tables are megabytes: keep the last few files only.
  while (tables.size > TABLES_KEPT) {
    const oldest = tables.keys().next().value as string;
    tables.delete(oldest);
  }
  return parsed;
};

export const parseSource = async (job: ParseJob): Promise<MetricRecordSample[]> =>
  job.kind === "lammps_log"
    ? thermoRecords(await lammpsTables(job), job.request, job.path)
    : walRecords(job.text, job.request, job.path);

export const resetParseCacheForTests = (): void => {
  tables.clear();
};
