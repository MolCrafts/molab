// ─────────────────────────────────────────────────────────────────────────────
// The experiment's Overview as data for the shared template, derived without
// React: the four tiles, the runs list, the timeline rows, what needs
// attention, and the definition. Its children are runs; nothing here names a
// particular experiment.
// ─────────────────────────────────────────────────────────────────────────────

import { quantile, type ScheduleItem } from "@/app/components/entity";
import {
  attemptChain,
  constantParameters,
  hasEarlierTrouble,
  latestAttempt,
  type ParameterAxis,
} from "@/app/renderers/experiment/experimentRuns";
import {
  declaredCellCount,
  experimentVerdict,
  firstLine,
} from "@/app/renderers/experiment/experimentStory";
import { runLabel } from "@/app/runs/runTitle";
import {
  attentionMark,
  chartGroupOf,
  isActiveStatus,
  isNotStarted,
  needsAttention,
  normalizeStatus,
  type StatusKey,
} from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { formatDuration, formatRelative, parseInstant } from "@/lib/format";

export type OverviewRun = Pick<
  RunSummary,
  | "id"
  | "name"
  | "title"
  | "status"
  | "parameters"
  | "executionHistory"
  | "errorMessage"
  | "experimentRevisionId"
>;

/** A tile as plain data: the template's tile without its click. */
export interface TileModel {
  key: "status" | "progress" | "wall" | "activity";
  label: string;
  value: string;
  status?: StatusKey;
  unit?: string;
  caption?: string;
  /** The ISO instant a time tile is about; the page shows it relative. */
  instant?: string;
}

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

/**
 * The sweep in words: "9 × 3 parameter grid", "5 values of seed". With cells
 * that have no run it says how many, so the grid is never claimed complete.
 */
export const gridCaption = (
  axes: readonly ParameterAxis[],
  runCount: number,
): string | undefined => {
  if (axes.length === 0) return undefined;
  if (axes.length === 1) {
    const axis = axes[0] as ParameterAxis;
    return `${axis.values.length} values of ${axis.key}`;
  }
  const sizes = axes.map((axis) => axis.values.length);
  const cells = sizes.reduce((product, size) => product * size, 1);
  const missing = cells - runCount;
  return `${sizes.join(" × ")} parameter grid${missing > 0 ? ` · ${missing} without a run` : ""}`;
};

const attemptSpan = (attempt: {
  startedAt: string | null;
  finishedAt: string | null;
}): number | null => {
  const start = parseInstant(attempt.startedAt);
  const end = parseInstant(attempt.finishedAt);
  return start === null || end === null ? null : Math.max(0, end - start) / 1000;
};

/** Seconds of every finished attempt, summed, and the median of each run's own sum. */
export const wallTime = (
  runs: readonly OverviewRun[],
): { total: number; medianPerRun: number; runs: number } | null => {
  const perRun = runs.flatMap((run) => {
    const spans = run.executionHistory.flatMap((attempt) => {
      const seconds = attemptSpan(attempt);
      return seconds === null ? [] : [seconds];
    });
    return spans.length > 0 ? [spans.reduce((sum, seconds) => sum + seconds, 0)] : [];
  });
  if (perRun.length === 0) return null;
  const sorted = [...perRun].sort((left, right) => left - right);
  return {
    total: perRun.reduce((sum, seconds) => sum + seconds, 0),
    medianPerRun: quantile(sorted, 0.5),
    runs: perRun.length,
  };
};

/**
 * The latest instant any attempt moved, and whose it was: a live attempt's
 * newest task event or metric record (the run page's Last activity), else
 * when an attempt was created, started or finished.
 */
export const lastActivity = (
  runs: readonly OverviewRun[],
): { at: string; runId: string; title: string } | null => {
  let best: { at: string; ms: number; runId: string; title: string } | null = null;
  for (const run of runs) {
    for (const attempt of run.executionHistory) {
      for (const at of [
        attempt.lastActivityAt ?? null,
        attempt.finishedAt,
        attempt.startedAt,
        attempt.createdAt,
      ]) {
        const ms = parseInstant(at);
        if (at && ms !== null && (best === null || ms > best.ms)) {
          best = { at, ms, runId: run.id, title: runLabel(run) };
        }
      }
    }
  }
  return best ? { at: best.at, runId: best.runId, title: best.title } : null;
};

const isTerminal = (status: string): boolean => {
  return !isNotStarted(status) && !isActiveStatus(status) && normalizeStatus(status) !== "problem";
};

/** Status · Progress · Wall time · Last activity. */
export const overviewTiles = (
  runs: readonly OverviewRun[],
  axes: readonly ParameterAxis[],
  parameterSpace: Record<string, unknown> | undefined,
): TileModel[] => {
  const declared = declaredCellCount(parameterSpace);
  const verdict = experimentVerdict(
    runs.map((run) => ({ id: run.id, status: run.status, parameters: run.parameters })),
    { declaredCells: declared },
  );
  const finished = runs.filter((run) => isTerminal(run.status)).length;
  const wall = wallTime(runs);
  const activity = lastActivity(runs);
  return [
    {
      key: "status",
      label: "Status",
      value: verdict.word,
      status: verdict.status,
      caption:
        verdict.state === "succeeded"
          ? runs.length === 1
            ? "the run finished"
            : "all runs finished"
          : verdict.subject,
    },
    {
      key: "progress",
      label: "Progress",
      value: `${finished} of ${runs.length}`,
      unit: "runs",
      caption:
        runs.length === 0
          ? declared > 0
            ? `${plural(declared, "combination", "combinations")} declared`
            : undefined
          : gridCaption(axes, runs.length),
    },
    {
      key: "wall",
      label: "Wall time",
      value: wall ? formatDuration(wall.total) : "—",
      caption: wall ? `median ${formatDuration(wall.medianPerRun)} per run` : undefined,
    },
    {
      key: "activity",
      label: "Last activity",
      value: activity ? formatRelative(activity.at) : "—",
      ...(activity ? { instant: activity.at } : {}),
      caption: activity?.title,
    },
  ];
};

export interface RunListRow {
  id: string;
  title: string;
  status: StatusKey;
  /** The latest attempt's id; null when the run never started. */
  attempt: string | null;
  /** The latest attempt is not the first. */
  retried: boolean;
  startedAt: string | null;
  /** Wall time of the latest attempt; null while it runs or before it starts. */
  seconds: number | null;
}

/** One row per run, the one that started last first; runs that never started last. */
export const runListRows = (runs: readonly OverviewRun[]): RunListRow[] =>
  runs
    .map((run): RunListRow => {
      const latest = latestAttempt(run);
      return {
        id: run.id,
        title: runLabel(run),
        status: normalizeStatus(run.status),
        attempt: latest?.executionId ?? null,
        retried: run.executionHistory.length > 1,
        startedAt: latest ? (latest.startedAt ?? latest.createdAt) : null,
        seconds: latest ? attemptSpan(latest) : null,
      };
    })
    .sort(
      (left, right) =>
        (parseInstant(right.startedAt) ?? Number.NEGATIVE_INFINITY) -
          (parseInstant(left.startedAt) ?? Number.NEGATIVE_INFINITY) ||
        left.title.localeCompare(right.title, undefined, { numeric: true }),
    );

/** One timeline row per run: when its latest attempt ran. */
export const scheduleItems = (runs: readonly OverviewRun[]): ScheduleItem[] =>
  runs.map((run) => {
    const latest = latestAttempt(run);
    return {
      id: run.id,
      label: runLabel(run),
      detail: latest?.executionId,
      start: parseInstant(latest?.startedAt),
      end: parseInstant(latest?.finishedAt),
      status: chartGroupOf(run.status),
    };
  });

export interface AttentionModel {
  key: string;
  title: string;
  reason: string;
  status: StatusKey;
}

/**
 * Runs whose latest attempt stopped without the result, then runs that got
 * there only after an earlier attempt stopped. The reason is the attempts in
 * order, with the error's first line when the latest one failed.
 */
export const attentionItems = (runs: readonly OverviewRun[]): AttentionModel[] =>
  runs
    .filter((run) => needsAttention(run.status, attentionMark(run)) || hasEarlierTrouble(run))
    .map((run): AttentionModel => {
      const stopped = needsAttention(run.status, attentionMark(run));
      const error = stopped ? firstLine(run.errorMessage) : null;
      return {
        key: run.id,
        title: runLabel(run),
        reason: [attemptChain(run), error].filter(Boolean).join(" · "),
        status: normalizeStatus(run.status),
      };
    })
    .sort(
      (left, right) =>
        Number(needsAttention(right.status)) - Number(needsAttention(left.status)) ||
        left.title.localeCompare(right.title, undefined, { numeric: true }),
    );

export interface DefinitionModel {
  varies: { key: string; count: number }[];
  constant: { key: string; value: string }[];
  /** The experiment-revision ids its runs were made from. */
  revisions: string[];
}

export const definitionOf = (
  runs: readonly OverviewRun[],
  axes: readonly ParameterAxis[],
): DefinitionModel => ({
  varies: axes.map((axis) => ({ key: axis.key, count: axis.values.length })),
  constant: constantParameters(runs),
  revisions: [...new Set(runs.map((run) => run.experimentRevisionId).filter(Boolean))],
});
