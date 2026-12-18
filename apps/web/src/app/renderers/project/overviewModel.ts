// ─────────────────────────────────────────────────────────────────────────────
// What the Project · Overview says (frames 211:6742 and 220:6192), derived
// without React from the run inventory: the readouts (Now · Runs · By status ·
// Last activity · Wall time), the open-attention set with each run's cause and
// rerun, the runs in flight, and the timeline (one lane per run, grouped by
// experiment). Every label comes from the run's parameters.
// ─────────────────────────────────────────────────────────────────────────────

import type { MetricFacts } from "@/app/renderers/run/runOps";
import { runPresentationStatus } from "@/app/runs/projections";
import type { RunSupersededBy, WorkspaceExecutionRow, WorkspaceRunRow } from "@/app/runs/types";
import {
  ATTENTION_GROUPS,
  type ChartGroupId,
  countStatuses,
  needsAttention,
  RUN_STATUSES,
  type StatusKey,
} from "@/app/status/vocabulary";
import {
  attemptsSeconds,
  buildRunLabel,
  formatClock,
  formatDateTime,
  formatDuration,
  formatJobRange,
  formatStep,
  formatValue,
  jobIdsOf,
  parseInstant,
} from "@/lib/format";

/** What the model needs of an experiment. */
export interface OverviewExperiment {
  id: string;
  name: string;
  /** When the experiment was created (for "created 3 d ago"). */
  created?: string | null;
}

const byStart = (left: WorkspaceExecutionRow, right: WorkspaceExecutionRow): number =>
  (parseInstant(left.startedAt ?? left.createdAt) ?? 0) -
    (parseInstant(right.startedAt ?? right.createdAt) ?? 0) ||
  left.executionId.localeCompare(right.executionId);

/** A run's attempts, oldest first. */
export const attemptsOf = (run: WorkspaceRunRow): WorkspaceExecutionRow[] =>
  run.executions.slice().sort(byStart);

/** The run's label and job id, built from its parameters. */
export const labelOf = (run: WorkspaceRunRow): { label: string; jobId: string } =>
  buildRunLabel(run.parameters, run.title ?? run.name);

// ── Readouts ─────────────────────────────────────────────────────────────────

export interface ProjectReadouts {
  running: number;
  queued: number;
  runCount: number;
  experimentCount: number;
  experimentsWithoutRuns: number;
  /** Present run states, in canonical order. */
  byStatus: { status: ChartGroupId; count: number }[];
  /** The newest start, finish or heartbeat, and whose it was. */
  lastActivity: { at: number; experimentName: string; label: string } | null;
  /** Sum of every run's attempt run times, seconds; null with no started attempt. */
  wallSeconds: number | null;
}

const activityAt = (execution: WorkspaceExecutionRow): number | null => {
  const values = [execution.finishedAt, execution.startedAt, execution.lastActivityAt ?? null]
    .map((value) => parseInstant(value))
    .filter((value): value is number => value !== null);
  return values.length ? Math.max(...values) : null;
};

export const readoutsOf = (
  experiments: readonly OverviewExperiment[],
  rows: readonly WorkspaceRunRow[],
  now: number = Date.now(),
): ProjectReadouts => {
  const counts = countStatuses(rows.map(runPresentationStatus));
  const withRuns = new Set(rows.map((run) => run.experimentId));
  let lastActivity: ProjectReadouts["lastActivity"] = null;
  let wall = 0;
  let anyWall = false;
  for (const run of rows) {
    const seconds = attemptsSeconds(run.executions, now);
    if (seconds !== null) {
      wall += seconds;
      anyWall = true;
    }
    for (const execution of run.executions) {
      const at = activityAt(execution);
      if (at !== null && (lastActivity === null || at > lastActivity.at))
        lastActivity = { at, experimentName: run.experimentName, label: labelOf(run).label };
    }
  }
  return {
    running: counts.running,
    queued: counts.queued,
    runCount: rows.length,
    experimentCount: experiments.length,
    experimentsWithoutRuns: experiments.filter((experiment) => !withRuns.has(experiment.id)).length,
    byStatus: RUN_STATUSES.map((status) => ({ status, count: counts[status] })).filter(
      (item) => item.count > 0,
    ),
    lastActivity,
    wallSeconds: anyWall ? wall : null,
  };
};

// ── Needs attention ──────────────────────────────────────────────────────────

export interface AttentionItem {
  run: WorkspaceRunRow;
  status: StatusKey;
  label: string;
  jobId: string;
  /** One line of what happened, from the attempt's record. */
  cause: string;
  /** The finished rerun of the same system and kind, when there is one. */
  rerun: (RunSupersededBy & { jobId: string }) | null;
  resolved: boolean;
  /** The resolution's instant, epoch ms. */
  resolvedAt: number | null;
}

const HEARTBEAT = /heartbeat is (\d+(?:\.\d+)?)s old/;
const HOST = /host[= ](\S+?)[\s),]/;
/** An interrupted run whose last heartbeat was this long before molab noticed gets both times. */
const LONG_SILENCE_S = 3600;

const durationOf = (execution: WorkspaceExecutionRow): number | null => {
  const start = parseInstant(execution.startedAt);
  const end = parseInstant(execution.finishedAt);
  return start === null || end === null ? null : Math.max(0, (end - start) / 1000);
};

const jobNoun = (run: WorkspaceRunRow): string => {
  const kind = typeof run.parameters.kind === "string" ? run.parameters.kind : "";
  return /(^|-)md$/.test(kind) ? "MD job" : "job";
};

/**
 * One sentence of what happened to the run's latest attempt: where molab lost
 * contact, or how the job ended. Product language, never the raw record.
 */
export const causeOf = (run: WorkspaceRunRow, status: StatusKey): string => {
  const attempts = attemptsOf(run);
  const last = attempts[attempts.length - 1];
  if (!last) return "";
  const message = last.errorMessage ?? "";
  const host = message.match(HOST)?.[1] ?? last.backendMetadata?.host ?? null;
  const on = host ? ` on ${host}` : "";
  const seconds = durationOf(last);
  if (status === "interrupted") {
    const silence = Number(message.match(HEARTBEAT)?.[1] ?? Number.NaN);
    const marked = parseInstant(last.finishedAt);
    if (Number.isFinite(silence) && silence > LONG_SILENCE_S && marked !== null) {
      const heard = marked - silence * 1000;
      const start = parseInstant(last.startedAt);
      const after =
        start === null ? "" : ` ${formatDuration(Math.max(0, (heard - start) / 1000))} after start`;
      return `Lost contact${after}${on}. Last heartbeat ${formatDateTime(heard)}; molab marked it interrupted at ${formatClock(marked)}.`;
    }
    return seconds === null
      ? `Lost contact${on}.`
      : `Lost contact ${formatDuration(seconds)} after start${on}.`;
  }
  const after = seconds === null ? "" : ` ${formatDuration(seconds)} after start`;
  if (/no exit|exit status|never ran/i.test(message))
    return `The ${jobNoun(run)} exited${after} without recording an exit status. The log may say why.`;
  const first = message.split("\n")[0]?.trim();
  return first
    ? `The ${jobNoun(run)} failed${after}: ${first}`
    : `The ${jobNoun(run)} failed${after}.`;
};

/**
 * The open-attention set (failed or interrupted, not resolved) and, kept apart,
 * the runs someone resolved — newest first. A rerun does not close a run.
 */
export const attentionItemsOf = (
  rows: readonly WorkspaceRunRow[],
): { open: AttentionItem[]; resolved: AttentionItem[] } => {
  const items = rows.flatMap((run): AttentionItem[] => {
    const status = runPresentationStatus(run);
    if (!(ATTENTION_GROUPS as readonly string[]).includes(status)) return [];
    const { label, jobId } = labelOf(run);
    const rerun = run.supersededBy
      ? { ...run.supersededBy, jobId: formatJobRange(jobIdsOf(run.supersededBy.jobLabel)) }
      : null;
    return [
      {
        run,
        status,
        label,
        jobId,
        cause: causeOf(run, status),
        rerun,
        resolved: !needsAttention(status, run.attention),
        resolvedAt: parseInstant(run.resolution?.resolvedAt),
      },
    ];
  });
  const newest = (left: AttentionItem, right: AttentionItem): number =>
    (parseInstant(attemptsOf(right.run).at(-1)?.finishedAt) ?? 0) -
    (parseInstant(attemptsOf(left.run).at(-1)?.finishedAt) ?? 0);
  return {
    open: items.filter((item) => !item.resolved).sort(newest),
    resolved: items.filter((item) => item.resolved).sort(newest),
  };
};

// ── In flight ────────────────────────────────────────────────────────────────

export interface InFlightItem {
  run: WorkspaceRunRow;
  status: StatusKey;
  label: string;
  jobId: string;
  /** Last heartbeat (newest task event or metric record), else the attempt start; epoch ms. Null while queued. */
  lastHeard: number | null;
}

/**
 * Running runs, oldest heartbeat first (the one most likely lost leads), then
 * queued runs, which have not been heard from yet, oldest first.
 */
export const inFlightOf = (rows: readonly WorkspaceRunRow[]): InFlightItem[] => {
  const items = rows.flatMap((run): (InFlightItem & { since: number })[] => {
    const status = runPresentationStatus(run);
    if (status !== "running" && status !== "queued") return [];
    const last = attemptsOf(run).at(-1);
    const lastHeard =
      status === "running"
        ? (parseInstant(last?.lastActivityAt) ?? parseInstant(last?.startedAt))
        : null;
    const since = parseInstant(last?.createdAt) ?? parseInstant(run.createdAt) ?? 0;
    return [{ run, status, ...labelOf(run), lastHeard, since }];
  });
  const order = (item: { status: StatusKey }): number => (item.status === "running" ? 0 : 1);
  return items
    .sort(
      (left, right) =>
        order(left) - order(right) ||
        (left.lastHeard ?? left.since) - (right.lastHeard ?? right.since),
    )
    .map(({ since: _since, ...item }) => item);
};

/**
 * The Step and steps/s cells of an In flight row, from the latest metric
 * records of the run's attempt: "75 001" and "2.44". Blank until a record
 * says so (a queued run, a run whose metrics are still being read).
 */
export const inFlightProgress = (
  facts: Pick<MetricFacts, "lastStep" | "speed"> | null | undefined,
): { step: string; speed: string } => ({
  step: facts?.lastStep == null ? "" : formatStep(facts.lastStep),
  speed: facts?.speed == null ? "" : formatValue(facts.speed),
});

// ── Timeline ─────────────────────────────────────────────────────────────────

export interface TimelineLane {
  run: WorkspaceRunRow;
  status: StatusKey;
  label: string;
  jobId: string;
  /** Each attempt's [start, end] in epoch ms; a live attempt ends now. */
  spans: [number, number][];
}

export interface TimelineGroup {
  experiment: OverviewExperiment;
  byStatus: { status: ChartGroupId; count: number }[];
  lanes: TimelineLane[];
}

export interface ProjectTimeline {
  groups: TimelineGroup[];
  /** Experiments with no run, in name order: one shared row. */
  empty: OverviewExperiment[];
  /** The drawn window, epoch ms; null with nothing started. */
  domain: [number, number] | null;
  /** Local midnights inside the window. */
  days: number[];
  /** The statuses the lanes draw, canonical order (the legend lists only these). */
  present: ChartGroupId[];
}

const DAY_MS = 86_400_000;

export const timelineOf = (
  experiments: readonly OverviewExperiment[],
  rows: readonly WorkspaceRunRow[],
  now: number = Date.now(),
): ProjectTimeline => {
  const lanesOf = (experimentId: string): TimelineLane[] =>
    rows
      .filter((run) => run.experimentId === experimentId)
      .map((run) => {
        const spans = attemptsOf(run).flatMap((attempt): [number, number][] => {
          const start = parseInstant(attempt.startedAt);
          if (start === null) return [];
          return [[start, Math.max(start, parseInstant(attempt.finishedAt) ?? now)]];
        });
        return { run, status: runPresentationStatus(run), ...labelOf(run), spans };
      })
      .filter((lane) => lane.spans.length > 0)
      .sort(
        (left, right) =>
          (left.spans[0]?.[0] ?? 0) - (right.spans[0]?.[0] ?? 0) ||
          left.run.createdAt.localeCompare(right.run.createdAt) ||
          left.jobId.localeCompare(right.jobId),
      );
  const groups = experiments
    .map((experiment) => {
      const lanes = lanesOf(experiment.id);
      const counts = countStatuses(lanes.map((lane) => lane.status));
      return {
        experiment,
        lanes,
        byStatus: RUN_STATUSES.map((status) => ({ status, count: counts[status] })).filter(
          (item) => item.count > 0,
        ),
      };
    })
    .filter((group) => group.lanes.length > 0)
    .sort((left, right) => left.experiment.name.localeCompare(right.experiment.name));
  const ran = new Set(groups.map((group) => group.experiment.id));
  const empty = experiments
    .filter((experiment) => !ran.has(experiment.id))
    .sort((left, right) => left.name.localeCompare(right.name));
  const starts = groups.flatMap((group) => group.lanes.flatMap((lane) => lane.spans[0]?.[0] ?? []));
  const ends = groups.flatMap((group) =>
    group.lanes.flatMap((lane) => lane.spans.map((s) => s[1])),
  );
  if (starts.length === 0) return { groups, empty, domain: null, days: [], present: [] };
  const first = Math.min(...starts);
  const last = Math.max(now, ...ends);
  // A little air before the first bar; the "now" line sits at the right edge.
  const pad = Math.max((last - first) * 0.04, 3_600_000);
  const domain: [number, number] = [first - pad, last + pad / 2];
  const days: number[] = [];
  const midnight = new Date(domain[0]);
  midnight.setHours(24, 0, 0, 0);
  for (let at = midnight.getTime(); at < domain[1]; ) {
    days.push(at);
    const next = new Date(at + DAY_MS + 3_600_000);
    next.setHours(0, 0, 0, 0);
    at = next.getTime();
  }
  const seen = new Set(groups.flatMap((group) => group.lanes.map((lane) => lane.status)));
  return {
    groups,
    empty,
    domain,
    days,
    present: RUN_STATUSES.filter((status) => seen.has(status)),
  };
};
