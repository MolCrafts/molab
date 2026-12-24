/** What a workflow graph and the journals of its runs say about one task. */

import { normalizeStatus } from "@/app/status/vocabulary";
import { readableLinks } from "./flowgram-document";
import type { LoopJson, ParallelJson, TaskGraphJson } from "./task-graph-ir";

const quantile = (sorted: readonly number[], fraction: number): number => {
  if (sorted.length === 0) return 0;
  const index = (sorted.length - 1) * fraction;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  const lowValue = sorted[low] ?? 0;
  if (low === high) return lowValue;
  return lowValue + ((sorted[high] ?? lowValue) - lowValue) * (index - low);
};

export interface TaskPlace {
  /** The tasks right before and right after, as the graph draws them. */
  inputs: string[];
  next: string[];
  /** The loop the task repeats in or decides, and the parallel block it is the body of. */
  loop: LoopJson | null;
  parallel: ParallelJson | null;
}

export const taskPlace = (graph: TaskGraphJson, taskId: string): TaskPlace => {
  const { forward } = readableLinks(graph);
  return {
    inputs: forward.filter((link) => link.to === taskId).map((link) => link.from),
    next: forward.filter((link) => link.from === taskId).map((link) => link.to),
    loop:
      (graph.loops ?? []).find((loop) => loop.until === taskId || loop.body.includes(taskId)) ??
      null,
    parallel: (graph.parallels ?? []).find((parallel) => parallel.body === taskId) ?? null,
  };
};

export interface TaskStats {
  /** Runs whose latest attempt has this task's result. */
  done: number;
  /** The median run time of the task where it ran, in seconds. */
  median: number | null;
}

/** Each task over the latest attempts of many runs. */
export const taskStats = (journals: readonly TaskGraphJson[]): Map<string, TaskStats> => {
  const seen = new Map<string, { done: number; seconds: number[] }>();
  for (const task of journals.flatMap((journal) => journal.task_configs)) {
    const { done, seconds } = seen.get(task.id) ?? { done: 0, seconds: [] };
    const succeeded = normalizeStatus(task.status) === "succeeded";
    const took =
      succeeded && !task.reusedFrom && task.startedAt && task.finishedAt
        ? (Date.parse(task.finishedAt) - Date.parse(task.startedAt)) / 1000
        : null;
    seen.set(task.id, {
      done: done + (succeeded ? 1 : 0),
      seconds: took === null ? seconds : [...seconds, took],
    });
  }
  return new Map(
    [...seen].map(([id, { done, seconds }]) => [
      id,
      {
        done,
        median:
          seconds.length > 0
            ? quantile(
                [...seconds].sort((a, b) => a - b),
                0.5,
              )
            : null,
      },
    ]),
  );
};

/** How many rounds the loop took, and in how many runs that left it: fewest first. */
export const roundCounts = (
  journals: readonly TaskGraphJson[],
  until: string,
): { rounds: number; runs: number }[] => {
  const counts = new Map<number, number>();
  for (const journal of journals) {
    const loop = journal.loops?.find((item) => item.until === until);
    const decided = journal.task_configs.find((task) => task.id === until);
    if (!loop?.rounds.length || normalizeStatus(decided?.status) !== "succeeded") continue;
    counts.set(loop.rounds.length, (counts.get(loop.rounds.length) ?? 0) + 1);
  }
  return [...counts]
    .map(([rounds, runs]) => ({ rounds, runs }))
    .sort((a, b) => a.rounds - b.rounds);
};
