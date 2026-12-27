/** What the Attempts tab says about each attempt, read off its record and journal. */

import { attemptStatus } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary } from "@/app/types";
import { formatClock } from "@/lib/format";
import type { TaskGraphJson, TaskNodeJson } from "@/plugins/workflow/task-graph-ir";
import { executionErrorText } from "./executionFailure";
import { heartbeatAt } from "./runOps";

export interface AttemptTasks {
  reused: number;
  ran: number;
  /** The task that was open when the attempt ended, or is open now. */
  open: string | null;
}

const isOpen = (task: TaskNodeJson): boolean =>
  !task.reusedFrom && Boolean(task.startedAt) && (!task.finishedAt || task.status === "failed");

export const attemptTasks = (graph: TaskGraphJson | undefined): AttemptTasks | null => {
  if (!graph) return null;
  const tasks = graph.task_configs;
  const open = tasks.find(isOpen);
  return {
    reused: tasks.filter((task) => task.reusedFrom).length,
    ran: tasks.filter((task) => !task.reusedFrom && task.startedAt).length,
    open: open ? open.label || open.id : null,
  };
};

/** Why an attempt that broke ended, and what a person can do or already did about it. */
export const attemptNotice = (
  attempt: ExecutionRecordSummary,
  history: readonly ExecutionRecordSummary[],
  open: string | null,
): string | null => {
  const status = attemptStatus(attempt);
  if (status !== "interrupted" && status !== "failed") return null;
  const next = history.find((item) => item.basedOnExecutionId === attempt.executionId);
  const after = next
    ? `${next.executionId} ${next.mode === "resume" ? "continued from here" : "started over from here"}.`
    : "Resume continues from what it finished.";
  if (status === "failed") {
    const reason = executionErrorText(attempt.error)?.split("\n")[0]?.replace(/\.?$/, ".");
    const where = open ? `${open} failed` : "The attempt failed";
    return `${where}${reason ? `: ${reason}` : "."} ${after}`;
  }
  const seen = formatClock(heartbeatAt(attempt));
  const during = open ? `, during ${open}` : "";
  return `The process stopped without finishing${seen ? `. Its last sign of life was at ${seen}` : ""}${during}. ${after}`;
};
