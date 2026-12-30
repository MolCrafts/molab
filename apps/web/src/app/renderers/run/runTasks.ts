/** The tasks of one attempt as the run Overview lists them, from the execution journals. */

import { attemptSeconds } from "@/app/renderers/run/runStory";
import type { TaskProgress } from "@/app/renderers/run/taskProgress";
import { normalizeStatus, type StatusKey } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary } from "@/app/types";
import type { TaskGraphJson, TaskNodeJson } from "@/plugins/workflow/task-graph-ir";

export interface TaskRow {
  id: string;
  label: string;
  /** `none` until it starts. */
  status: StatusKey;
  /** The attempt that computed a reused result; null when this attempt ran the task. */
  from: string | null;
  /** How long it ran, in the attempt that ran it. */
  seconds: number | null;
  error: string | null;
  progress: TaskProgress | null;
}

const statusOf = (task: TaskNodeJson): StatusKey =>
  task.startedAt || task.finishedAt ? normalizeStatus(task.status) : "none";

const secondsOf = (task: TaskNodeJson, now: number): number | null =>
  task.startedAt
    ? attemptSeconds(
        {
          startedAt: task.startedAt,
          finishedAt: task.finishedAt ?? null,
        } as ExecutionRecordSummary,
        now,
      )
    : null;

/** The attempt and the task record that produced *task*'s result, following reuse back. */
const originOf = (
  task: TaskNodeJson,
  graphs: ReadonlyMap<string, TaskGraphJson>,
): TaskNodeJson | null => {
  let current: TaskNodeJson | undefined = task;
  const seen = new Set<string>();
  while (current?.reusedFrom && !seen.has(current.reusedFrom)) {
    const from: string = current.reusedFrom;
    seen.add(from);
    current = graphs.get(from)?.task_configs.find((item) => item.id === task.id);
  }
  return current && !current.reusedFrom ? current : null;
};

export const taskRows = (
  executionId: string,
  /** The journals of the attempt and of the ones it was based on, by execution id. */
  graphs: ReadonlyMap<string, TaskGraphJson>,
  progress: ReadonlyMap<string, TaskProgress>,
  now: number,
): TaskRow[] =>
  (graphs.get(executionId)?.task_configs ?? []).map((task) => {
    const origin = originOf(task, graphs);
    const status = statusOf(task);
    return {
      id: task.id,
      label: task.label || task.id,
      status,
      from: task.reusedFrom ?? null,
      seconds: origin ? secondsOf(origin, now) : null,
      error: task.error ?? null,
      progress: status === "running" ? (progress.get(task.id) ?? null) : null,
    };
  });

/** Run time the attempt did not spend, because earlier results were reused. */
export const reusedSeconds = (rows: readonly TaskRow[]): number | null => {
  const reused = rows.filter((row) => row.from !== null && row.seconds !== null);
  return reused.length > 0 ? reused.reduce((sum, row) => sum + (row.seconds ?? 0), 0) : null;
};

/** The attempt and the attempts it was based on, newest first. */
export const lineageOf = (
  history: readonly ExecutionRecordSummary[],
  executionId: string | undefined,
): ExecutionRecordSummary[] => {
  const byId = new Map(history.map((item) => [item.executionId, item]));
  const line: ExecutionRecordSummary[] = [];
  let current = executionId ? byId.get(executionId) : undefined;
  while (current && !line.includes(current)) {
    line.push(current);
    current = current.basedOnExecutionId ? byId.get(current.basedOnExecutionId) : undefined;
  }
  return line;
};
