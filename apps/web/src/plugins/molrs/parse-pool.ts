/**
 * Parsing off the page: a few Web Workers run `parseSource`.
 *
 * A project's Metrics tab reads one solver log per run, thirty at a time;
 * parsed on the main thread they froze the page for seconds. The pool keeps
 * the page responsive and parses on several cores.
 *
 * - No `Worker` (tests, an old browser), or a worker that fails to load:
 *   the job runs on the main thread, as before. A failure to load marks the
 *   pool broken and every job still waiting on it is run here, so nothing is
 *   lost and nothing waits forever.
 * - A file goes back to the worker that parsed it last, whose cache holds its
 *   tables: a zoom re-slices there instead of re-parsing.
 * - A reader error (a malformed log) is that source's error, not the pool's.
 */

import type { MetricRecordSample } from "@/lib/contribution-types";
import { type ParseJob, parseSource } from "./parse";

interface Slot {
  worker: Worker;
  busy: number;
}

interface Pending {
  job: ParseJob;
  slot: Slot;
  resolve: (records: MetricRecordSample[]) => void;
  reject: (error: Error) => void;
}

const POOL_SIZE = (): number => {
  const cores = typeof navigator === "undefined" ? 2 : (navigator.hardwareConcurrency ?? 2);
  return Math.max(1, Math.min(4, cores - 1));
};

/** Files remembered for affinity; past this the oldest are forgotten. */
const AFFINITY_KEPT = 256;

let slots: Slot[] | null = null;
let broken = false;
let nextId = 0;
const pending = new Map<number, Pending>();
const affinity = new Map<string, Slot>();

const runHere = (entry: Pending) => {
  parseSource(entry.job).then(entry.resolve, entry.reject);
};

const breakPool = () => {
  broken = true;
  for (const [id, entry] of pending) {
    pending.delete(id);
    runHere(entry);
  }
  for (const slot of slots ?? []) slot.worker.terminate();
  slots = null;
  affinity.clear();
};

const createSlots = (): Slot[] | null => {
  if (typeof Worker === "undefined") return null;
  try {
    return Array.from({ length: POOL_SIZE() }, () => {
      const worker = new Worker(new URL("./parse.worker.ts", import.meta.url), {
        type: "module",
        name: "molrs-parse",
      });
      const slot: Slot = { worker, busy: 0 };
      worker.onmessage = (
        event: MessageEvent<{ id: number; records?: MetricRecordSample[]; error?: string }>,
      ) => {
        const entry = pending.get(event.data.id);
        if (!entry) return;
        pending.delete(event.data.id);
        slot.busy -= 1;
        if (event.data.error !== undefined) entry.reject(new Error(event.data.error));
        else entry.resolve(event.data.records ?? []);
      };
      // A worker that cannot load its script (or its WASM) fails here, not
      // per job: the page parses everything itself from now on.
      worker.onerror = (event) => {
        event.preventDefault();
        breakPool();
      };
      return slot;
    });
  } catch {
    return null;
  }
};

const slotFor = (pool: Slot[], key: string): Slot => {
  const remembered = affinity.get(key);
  if (remembered && pool.includes(remembered)) return remembered;
  const slot = pool.reduce((best, candidate) => (candidate.busy < best.busy ? candidate : best));
  affinity.set(key, slot);
  if (affinity.size > AFFINITY_KEPT) {
    affinity.delete(affinity.keys().next().value as string);
  }
  return slot;
};

export const parseOffThread = (job: ParseJob): Promise<MetricRecordSample[]> => {
  if (broken) return parseSource(job);
  slots ??= createSlots();
  if (!slots) {
    broken = true;
    return parseSource(job);
  }
  const pool = slots;
  return new Promise((resolve, reject) => {
    const slot = slotFor(pool, `${job.kind}:${job.path}:${job.revision ?? job.text.length}`);
    const id = nextId;
    nextId += 1;
    pending.set(id, { job, slot, resolve, reject });
    slot.busy += 1;
    slot.worker.postMessage({ id, job });
  });
};

export const resetParsePoolForTests = (): void => {
  for (const slot of slots ?? []) slot.worker.terminate();
  slots = null;
  broken = false;
  pending.clear();
  affinity.clear();
};
