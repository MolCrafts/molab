/**
 * How far an attempt's tasks are, from the metric samples that say so: a
 * sample tagged `progress_total` counts completed units in its step (see
 * docs/en/guide/tracking.md). A task that reports no total has no progress.
 */

import type { MetricRecordSample } from "@/lib/contribution-types";

export interface TaskProgress {
  task: string;
  /** 0 to 1; the mean over the parts when the task has several. */
  fraction: number;
  /** Parallel parts of one task ("replica_1/…", "replica_2/…"); empty for a single track. */
  parts: { label: string; fraction: number }[];
}

/** "replica_1/pressure" → "replica_1": a numbered prefix is one parallel part of the task. */
const partOf = (key: string): string => {
  const prefix = key.slice(0, Math.max(0, key.lastIndexOf("/")));
  return /\d$/.test(prefix) ? prefix : "";
};

const progressOf = (task: string, byPart: ReadonlyMap<string, number>): TaskProgress => {
  const parts = [...byPart]
    .filter(([label]) => label !== "")
    .map(([label, fraction]) => ({ label, fraction }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const fractions = parts.length > 0 ? parts.map((part) => part.fraction) : [...byPart.values()];
  return {
    task,
    fraction: fractions.reduce((sum, value) => sum + value, 0) / fractions.length,
    parts: parts.length > 1 ? parts : [],
  };
};

/** Task id → its progress, for the tasks that report a total, in the order they reported. */
export const taskProgress = (
  records: readonly MetricRecordSample[] = [],
): Map<string, TaskProgress> => {
  const tracks = new Map<string, Map<string, number>>();
  for (const { k, s, tags } of records) {
    const total = Number(tags?.progress_total);
    if (typeof tags?.task !== "string" || typeof s !== "number" || !(total > 0)) continue;
    const parts = tracks.get(tags.task) ?? new Map<string, number>();
    const part = partOf(k);
    parts.set(part, Math.max(parts.get(part) ?? 0, Math.min(1, s / total)));
    tracks.set(tags.task, parts);
  }
  return new Map([...tracks].map(([task, parts]) => [task, progressOf(task, parts)]));
};

/** "39%". */
export const percentText = (fraction: number): string => `${Math.round(fraction * 100)}%`;
