/**
 * What the Molq run view reads off one attempt (L14): its scheduler files, the
 * job's name, its submission facts and its times. Pure, so the view only
 * paints. Every value comes from the execution record; nothing is invented.
 */

import type { AttemptFile, FileTypeMatcher } from "@molcrafts/molab-plugin";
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

/** Where it ran: the cluster, else the target it was submitted to. */
export const jobPlace = (executor: Record<string, string>): string | undefined =>
  executor.cluster_name ?? executor.target;

const secondsBetween = (
  from: string | null | undefined,
  to: string | null | undefined,
): number | null => {
  const [start, end] = [parseInstant(from), parseInstant(to)];
  return start !== null && end !== null && end >= start ? (end - start) / 1000 : null;
};

/** Seconds in the queue, submitted to started. */
export const waitedSeconds = (record: ExecutionResponse | undefined): number | null =>
  secondsBetween(record?.createdAt, record?.startedAt);

/** Seconds from started to ended; null unless the record holds both. */
export const jobSeconds = (record: ExecutionResponse | undefined): number | null =>
  secondsBetween(record?.startedAt, record?.finishedAt);
