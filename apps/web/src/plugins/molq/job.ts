/**
 * What the Molq run view reads off one attempt (L14): its scheduler files, the
 * job's name, what it asked for and its times. Pure, so the view only paints.
 * Every value comes from the record or the scheduler; nothing is invented.
 */

import type { AttemptFile, FileTypeMatcher } from "@molcrafts/molab-plugin";
import type { ExecutionJobResponse } from "@/api/generated/models/ExecutionJobResponse";
import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import { parseInstant } from "@/lib/format";

/**
 * Scheduler evidence under the attempt's `jobs/`: the files molq keeps per job
 * (`jobs/.molq/jobs/<id>/`), and the flat copies a reaped attempt has.
 */
export const SCHEDULER_FILES: FileTypeMatcher = {
  patterns: [
    "jobs/*.sh",
    "jobs/*.out",
    "jobs/*.err",
    "jobs/.molq/jobs/*/launch",
    "jobs/.molq/jobs/*/stdout",
    "jobs/.molq/jobs/*/stderr",
  ],
};

export type JobPart = "launch" | "output" | "errors";

const PARTS: readonly { part: JobPart; ending: RegExp }[] = [
  { part: "launch", ending: /(\.sh|\/launch)$/ },
  { part: "output", ending: /(\.out|\/stdout)$/ },
  { part: "errors", ending: /(\.err|\/stderr)$/ },
];

/** Which job a scheduler file belongs to, and what it holds. */
const jobFileOf = (path: string): { job: string; order: number } => {
  const order = PARTS.findIndex(({ ending }) => ending.test(path));
  const ending = PARTS[order]?.ending;
  return { job: (ending ? path.replace(ending, "") : path).split("/").pop() ?? path, order };
};

/** The scheduler files, a job's script, stdout and stderr together. */
export const sortSchedulerFiles = (files: readonly AttemptFile[]): AttemptFile[] =>
  [...files].sort((a, b) => {
    const [left, right] = [jobFileOf(a.relPath), jobFileOf(b.relPath)];
    return left.job.localeCompare(right.job) || left.order - right.order;
  });

/** The files of the attempt's job: the recorded id's, else the last job's. */
export const jobFiles = (
  files: readonly AttemptFile[],
  jobId: string | undefined,
): Partial<Record<JobPart, string>> => {
  const sorted = sortSchedulerFiles(files).map(({ relPath }) => ({
    relPath,
    ...jobFileOf(relPath),
  }));
  const job = sorted.some((file) => file.job === jobId) ? jobId : sorted.at(-1)?.job;
  return Object.fromEntries(
    sorted
      .filter((file) => file.job === job)
      .flatMap(({ relPath, order }) => {
        const part = PARTS[order]?.part;
        return part ? [[part, relPath] as const] : [];
      }),
  );
};

/** The record's executor metadata as text (molq stores `dict[str, str]`). */
export const executorText = (record: ExecutionResponse | undefined): Record<string, string> =>
  Object.fromEntries(
    Object.entries(record?.executor ?? {})
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]),
  );

export const isMolqExecutor = (executor: Record<string, string>): boolean =>
  executor.backend === "molq";

/** The scheduler's id first, molq's own when that is all there is. */
export const jobId = (executor: Record<string, string>): string | undefined =>
  executor.scheduler_job_id ?? executor.job_id;

/** Where it ran: the target it was submitted to, else the cluster. */
export const jobPlace = (executor: Record<string, string>): string | undefined =>
  executor.target ?? executor.cluster_name;

/** The job's own times where the scheduler gave them, else the record's. */
export interface JobTimes {
  submitted: string | null;
  /** When the scheduler expects to start it; null once it started. */
  expected: string | null;
  started: string | null;
  ended: string | null;
}

export const jobTimes = (
  record: ExecutionResponse | undefined,
  job: ExecutionJobResponse | undefined,
): JobTimes => {
  const started = job?.startedAt ?? record?.startedAt ?? null;
  const ended = job?.endedAt ?? record?.finishedAt ?? null;
  return {
    submitted: job?.submittedAt ?? record?.createdAt ?? null,
    expected: started || ended ? null : (job?.estimatedStartAt ?? null),
    started,
    ended,
  };
};

/** Seconds from one time to another; null unless both are known and in order. */
export const secondsBetween = (
  from: string | null | undefined,
  to: string | null | undefined,
): number | null => {
  const [start, end] = [parseInstant(from), parseInstant(to)];
  return start !== null && end !== null && end >= start ? (end - start) / 1000 : null;
};

/** A scheduler's word as text: `out_of_memory` reads "Out of memory". */
export const jobWords = (word: string): string => {
  const text = word.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** A number of things a job asked for, or null when it did not ask. */
const asked = (value: unknown, one: string, many = `${one}s`): string | null =>
  typeof value === "number" ? `${value} ${value === 1 ? one : many}` : null;

/** What the job asked for, in one line: "4 CPUs, 8GB, 1 A100 GPU". */
export const askedFor = (job: Readonly<Record<string, unknown>> | null): string | null => {
  if (!job) return null;
  const model = typeof job.gpu_type === "string" ? `${job.gpu_type} ` : "";
  const memory = typeof job.mem === "string" ? job.mem : null;
  const parts = [asked(job.cpus, "CPU"), memory, asked(job.gpus, `${model}GPU`)];
  return parts.filter(Boolean).join(", ") || null;
};
