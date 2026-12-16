// ─────────────────────────────────────────────────────────────────────────────
// A run's Overview as data: the tasks of one attempt in dependency order, and
// what the Overview template's slots say about them (tiles, status counts,
// timeline rows, attention, definition). Pure: no React, no queries.
// ─────────────────────────────────────────────────────────────────────────────

import { formatSpan } from "@/app/components/entity";
import { executionErrorText, isFailureStatus } from "@/app/renderers/run/executionFailure";
import { type ComparedRun, parameterRows } from "@/app/renderers/run/runCompare";
import {
  attemptSeconds,
  attemptTarget,
  type ClockRow,
  clockOf,
} from "@/app/renderers/run/runStory";
import {
  countStatuses,
  normalizeStatus,
  STATUS,
  type StatusCounts,
  type StatusKey,
} from "@/app/status/vocabulary";
import type { ExecutionRecordSummary } from "@/app/types";
import { formatRelative, parseInstant } from "@/lib/format-time";
import type { TaskGraphJson } from "@/plugins/workflow/task-graph-ir";

/** One workflow task of the attempt the page shows. */
export interface RunTask {
  id: string;
  label: string;
  status: StatusKey;
  /** How the body ran (`thread` / `process` / `inline`), when the journal says. */
  executor: string | null;
  /** The attempt its output was seeded from; null when it ran here. */
  reusedFrom: string | null;
  /** Its output came from the cache or an earlier attempt: the body did not run. */
  reused: boolean;
  /** Epoch ms; null when the body never started. */
  start: number | null;
  /** Null while it runs, or when it never started. */
  end: number | null;
  /** Seconds the body ran; in-flight work counts up to `now`. */
  seconds: number | null;
  error: string | null;
  /** Longest path from a task with no upstream: tasks of one level can run together. */
  level: number;
  upstream: string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

const firstLine = (value: string | null): string | null =>
  value
    ?.split("\n")
    .find((line) => line.trim().length > 0)
    ?.trim() ?? null;

export interface JournalExtra {
  executor: string | null;
  seededFrom: string | null;
}

/**
 * What the journal records of a task beyond the graph: the executor its body
 * ran under, and the attempt its output was seeded from (the record's own
 * `seeded_from`, else the header's).
 */
export const journalExtras = (journal: unknown): Map<string, JournalExtra> => {
  const extras = new Map<string, JournalExtra>();
  if (!isRecord(journal)) return extras;
  const header = isRecord(journal.seeded_from) ? journal.seeded_from : {};
  const records = Array.isArray(journal.task_configs) ? journal.task_configs : [];
  for (const record of records) {
    if (!isRecord(record)) continue;
    const id = text(record.id) ?? text(record.task_id) ?? text(record.name);
    if (!id) continue;
    const seed = header[id];
    extras.set(id, {
      executor: text(record.executor),
      seededFrom:
        text(record.seeded_from) ?? (isRecord(seed) ? text(seed.execution_id) : text(seed)) ?? null,
    });
  }
  return extras;
};

/**
 * Tasks in dependency order with their level (longest path from a root).
 * Ties keep the journal's order; tasks on a cycle keep it too, after the rest.
 */
export const dependencyOrder = (
  ids: readonly string[],
  links: readonly { from: string; to: string }[],
): { id: string; level: number; upstream: string[] }[] => {
  const known = new Set(ids);
  const upstream = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const link of links) {
    if (!known.has(link.from) || !known.has(link.to) || link.from === link.to) continue;
    const list = upstream.get(link.to) as string[];
    if (!list.includes(link.from)) list.push(link.from);
  }
  const level = new Map<string, number>();
  let progressed = true;
  while (progressed && level.size < ids.length) {
    progressed = false;
    for (const id of ids) {
      if (level.has(id)) continue;
      const deps = upstream.get(id) as string[];
      if (!deps.every((dep) => level.has(dep))) continue;
      level.set(
        id,
        deps.length === 0 ? 0 : Math.max(...deps.map((dep) => level.get(dep) ?? 0)) + 1,
      );
      progressed = true;
    }
  }
  const last = Math.max(-1, ...level.values()) + 1;
  return ids
    .map((id, index) => ({
      id,
      index,
      level: level.get(id) ?? last,
      upstream: upstream.get(id) as string[],
    }))
    .sort((left, right) => left.level - right.level || left.index - right.index)
    .map(({ id, level: depth, upstream: deps }) => ({ id, level: depth, upstream: deps }));
};

/**
 * The attempt's tasks in dependency order. `graph` is the journal as the task
 * graph (or the workflow definition before anything is journalled); `journal`
 * is the journal as the server sent it, read only for `journalExtras`.
 */
export const runTasks = (
  graph: TaskGraphJson | null,
  journal: unknown,
  attempt: ExecutionRecordSummary | null,
  now = Date.now(),
): RunTask[] => {
  const tasks = graph?.task_configs ?? [];
  const extras = journalExtras(journal);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const attemptStatus = attempt ? normalizeStatus(attempt.status) : "pending";
  return dependencyOrder(
    tasks.map((task) => task.id),
    graph?.links ?? [],
  ).flatMap(({ id, level, upstream }): RunTask[] => {
    const task = byId.get(id);
    if (!task) return [];
    const extra = extras.get(id);
    const journalled = normalizeStatus(task.status ?? "pending");
    const reusedFrom = extra?.seededFrom ?? null;
    const reused = journalled === "cached" || reusedFrom !== null;
    const start = parseInstant(task.startedAt);
    const live = journalled === "running" || journalled === "finalizing";
    const end = start === null || live ? null : parseInstant(task.finishedAt);
    const stopped = journalled === "failed" || journalled === "interrupted";
    // A task whose body never started is waiting (queued attempt) or not run,
    // whatever the journal called it (`skipped`); a failure stays a failure.
    const status: StatusKey = reused
      ? "cached"
      : start === null && !stopped
        ? attemptStatus === "queued"
          ? "queued"
          : "pending"
        : journalled;
    return [
      {
        id,
        label: task.label || task.id,
        status,
        executor: extra?.executor ?? null,
        reusedFrom,
        reused,
        start: reused ? null : start,
        end: reused ? null : end,
        seconds: reused || start === null ? null : Math.max(0, (end ?? now) - start) / 1000,
        error: text(task.error),
        level,
        upstream,
      },
    ];
  });
};

/** Tasks by status for the dial; a reused task finished successfully, so it counts as one. */
export const taskCounts = (tasks: readonly RunTask[]): StatusCounts =>
  countStatuses(tasks.map((task) => (task.reused ? "succeeded" : task.status)));

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export interface TileData {
  key: string;
  label: string;
  value: string;
  status?: StatusKey;
  unit?: string;
  caption?: string;
  /** The ISO instant a time tile is about; the page shows it relative. */
  instant?: string;
}

/** The task that moved last, and when. */
export const lastActivity = (
  tasks: readonly RunTask[],
): { at: number; task: RunTask; verb: string } | null => {
  let latest: { at: number; task: RunTask; verb: string } | null = null;
  for (const task of tasks) {
    const at = task.end ?? task.start;
    if (at === null || (latest && latest.at >= at)) continue;
    latest = {
      at,
      task,
      verb: task.end === null ? "started" : STATUS[task.status].word.toLowerCase(),
    };
  }
  return latest;
};

/** Something other than a task that moved: the attempt's metric files. */
export interface OtherActivity {
  /** ISO instant. */
  at: string;
  caption: string;
}

/**
 * The headline tiles: Progress (when the attempt has tasks), Wall time, Last
 * activity. The status is the verdict line's, so it is not a tile again.
 */
export const overviewTiles = (
  attempt: ExecutionRecordSummary | null,
  tasks: readonly RunTask[],
  now = Date.now(),
  other: OtherActivity | null = null,
): TileData[] => {
  if (!attempt) return [];
  const reused = tasks.filter((task) => task.reused).length;
  const done = tasks.filter((task) => task.status === "succeeded").length + reused;
  const failed = tasks.filter(
    (task) => task.status === "failed" || task.status === "interrupted",
  ).length;
  const running = tasks.filter(
    (task) => task.status === "running" || task.status === "finalizing",
  ).length;
  const progressCaption = [
    reused > 0 ? `${reused} reused from cache` : null,
    failed > 0 ? `${failed} failed` : null,
    running > 0 ? `${running} running` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const seconds = attemptSeconds(attempt, now);
  const task = lastActivity(tasks);
  const otherAt = other ? parseInstant(other.at) : null;
  const attemptInstant =
    attempt.finishedAt ?? attempt.lastActivityAt ?? attempt.startedAt ?? attempt.createdAt;
  const activity: { at: string; caption: string } | null =
    task && (otherAt === null || task.at >= otherAt)
      ? { at: new Date(task.at).toISOString(), caption: `${task.task.label} ${task.verb}` }
      : other && otherAt !== null
        ? other
        : parseInstant(attemptInstant) !== null
          ? { at: attemptInstant as string, caption: `attempt ${attempt.executionId}` }
          : null;
  return [
    ...(tasks.length > 0
      ? [
          {
            key: "progress",
            label: "Progress",
            value: `${done} of ${tasks.length}`,
            unit: "tasks",
            ...(progressCaption ? { caption: progressCaption } : {}),
          },
        ]
      : []),
    {
      key: "wall",
      label: "Wall time",
      value: seconds === null ? "—" : formatSpan(seconds),
      ...(attemptTarget(attempt) ? { caption: attemptTarget(attempt) as string } : {}),
    },
    activity
      ? {
          key: "activity",
          label: "Last activity",
          value: formatRelative(activity.at),
          instant: activity.at,
          caption: activity.caption,
        }
      : { key: "activity", label: "Last activity", value: "—" },
  ];
};

/** The tasks on the attempt's clock: a bar for what ran, a word for the rest. */
export const taskClockRows = (
  tasks: readonly RunTask[],
  attempt: ExecutionRecordSummary | null,
): ClockRow[] => {
  const attemptStatus = attempt ? normalizeStatus(attempt.status) : "pending";
  return tasks.map((task) => {
    const note =
      task.start !== null
        ? null
        : task.reused
          ? task.reusedFrom
            ? `reused from ${task.reusedFrom}`
            : "reused"
          : attemptStatus === "queued" || attemptStatus === "pending"
            ? "waiting"
            : attemptStatus === "running" || attemptStatus === "finalizing"
              ? "not started"
              : "not run";
    return {
      key: task.id,
      label: task.label,
      status: task.status,
      start: task.start,
      end: task.end,
      note,
      tip: [
        `${task.label} · ${STATUS[task.status].word}${
          task.seconds === null ? "" : ` · ${formatSpan(task.seconds)}`
        }`,
        task.executor ?? "",
        task.error ?? "",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  });
};

export interface AttentionData {
  key: string;
  title: string;
  reason: string;
  status: StatusKey;
  /** What selecting it opens: the task, or the Attempts tab. */
  target: { kind: "task"; taskId: string } | { kind: "attempts" };
}

/**
 * What needs a person: tasks that failed or were interrupted, the attempt's
 * own error when no task already says it, and the run's other attempts that
 * did not succeed.
 */
export const runAttention = (
  tasks: readonly RunTask[],
  attempt: ExecutionRecordSummary | null,
  history: readonly ExecutionRecordSummary[],
): AttentionData[] => {
  const items: AttentionData[] = tasks
    .filter((task) => task.status === "failed" || task.status === "interrupted")
    .map((task) => ({
      key: `task:${task.id}`,
      title: task.label,
      reason: firstLine(task.error) ?? STATUS[task.status].word,
      status: task.status,
      target: { kind: "task", taskId: task.id },
    }));
  if (attempt) {
    const status = normalizeStatus(attempt.status);
    const error = executionErrorText(attempt.error);
    const said = tasks.some((task) => task.error !== null && error?.includes(task.error));
    if (error && (status === "failed" || status === "interrupted") && !said) {
      items.push({
        key: `attempt:${attempt.executionId}`,
        title: `attempt ${attempt.executionId}`,
        reason: firstLine(error) ?? STATUS[status].word,
        status,
        target: { kind: "attempts" },
      });
    }
  }
  for (const other of history) {
    if (other.executionId === attempt?.executionId || !isFailureStatus(other.status)) continue;
    const status = normalizeStatus(other.status);
    const at = clockOf(other.finishedAt ?? other.startedAt ?? other.createdAt);
    items.push({
      key: `earlier:${other.executionId}`,
      title: `attempt ${other.executionId}`,
      reason: [
        `${STATUS[status].word}${at ? ` at ${at}` : ""}`,
        firstLine(executionErrorText(other.error)),
      ]
        .filter(Boolean)
        .join(" · "),
      status,
      target: { kind: "attempts" },
    });
  }
  return items;
};

/** Task names in dependency order: an arrow between steps, a comma between tasks of one step. */
export const workflowChain = (tasks: readonly RunTask[]): string => {
  const steps = new Map<number, string[]>();
  for (const task of tasks) steps.set(task.level, [...(steps.get(task.level) ?? []), task.label]);
  return [...steps.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, labels]) => labels.join(", "))
    .join(" → ");
};

export interface DefinitionData {
  /** This run's values of the parameters that vary across its experiment. */
  varies: { key: string; value: string }[];
  /** Its other parameters. */
  constant: { key: string; value: string }[];
  /** The task chain: "prepare → simulate, analyse → report" (a comma joins tasks of one step). */
  workflow: string;
  /** "e01 · initial". */
  attempts: string[];
}

export const runDefinition = (
  self: ComparedRun,
  siblings: readonly ComparedRun[],
  tasks: readonly RunTask[],
  history: readonly ExecutionRecordSummary[],
): DefinitionData => {
  const rows = parameterRows(self, siblings, null);
  const pick = (role: "swept" | "fixed") =>
    rows.filter((row) => row.role === role).map(({ key, value }) => ({ key, value }));
  return {
    varies: pick("swept"),
    constant: pick("fixed"),
    workflow: workflowChain(tasks),
    attempts: history.map((execution) => `${execution.executionId} · ${execution.mode}`),
  };
};

/** `sha256:1a2b…9f0e`: enough of a digest to tell two apart. */
export const shortHash = (hash: string): string => {
  const [scheme, digest] = hash.includes(":") ? hash.split(":", 2) : ["", hash];
  const body = digest ?? "";
  const short = body.length > 12 ? `${body.slice(0, 4)}…${body.slice(-4)}` : body;
  return scheme ? `${scheme}:${short}` : short;
};

/** "3 tasks in 2 steps": how the workflow is arranged. */
export const structureReadout = (tasks: readonly RunTask[]): string | null => {
  if (tasks.length === 0) return null;
  const levels = new Set(tasks.map((task) => task.level)).size;
  return `${plural(tasks.length, "task", "tasks")} in ${plural(levels, "step", "steps")}`;
};
