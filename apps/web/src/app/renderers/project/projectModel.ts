// ─────────────────────────────────────────────────────────────────────────────
// What a project's pages say, derived without React from the run inventory:
// one fact sheet per experiment, the project's roll-up, and their mapping onto
// the slots of the two shared templates (Overview, Explore). Every label comes
// from the data; nothing here knows a particular experiment.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  CountBar,
  ExploreFacet,
  ExploreItem,
  OverviewTile,
  TimeBucket,
} from "@/app/components/entity";
import { timeBuckets } from "@/app/components/entity";
import { durationPointsOf } from "@/app/dashboard/dashboardWidgets";
import { runPresentationStatus } from "@/app/runs/projections";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceExecutionRow, WorkspaceRunRow } from "@/app/runs/types";
import {
  type ChartGroupId,
  chartGroupOf,
  countStatuses,
  isActiveStatus,
  needsAttention,
  normalizeStatus,
  type StatusCounts,
  type StatusKey,
  statusSpec,
  statusWord,
  toneColor,
} from "@/app/status/vocabulary";
import { formatDuration, formatRelative, parseInstant } from "@/lib/format";

/** What the model needs of an experiment. */
export interface ExperimentInput {
  id: string;
  name: string;
  workflowKind?: "code" | "document" | null;
}

/** One experiment of the project, as its runs describe it. */
export interface ExperimentFacts {
  id: string;
  name: string;
  /** The status its runs add up to (see `rollupStatus`). */
  status: StatusKey;
  /** Latest status of each run. */
  counts: StatusCounts;
  runCount: number;
  /** Runs whose latest attempt succeeded. */
  doneCount: number;
  /** Sum of its finished runs' durations; null when none has finished. */
  wallSeconds: number | null;
  finishedRuns: number;
  /** Earliest attempt start, epoch ms. */
  startedAt: number | null;
  /** Latest attempt finish, epoch ms. */
  finishedAt: number | null;
  /** Latest start or finish instant, epoch ms. */
  lastActivityAt: number | null;
  /** A run is queued, running or finalizing. */
  active: boolean;
  workflowKind: "code" | "document" | null;
}

export interface ProjectFacts {
  experiments: ExperimentFacts[];
  status: StatusKey;
  /** Latest status of each run of the project. */
  counts: StatusCounts;
  runCount: number;
  doneCount: number;
  wallSeconds: number | null;
  finishedRuns: number;
  activeExperiments: number;
  attentionExperiments: number;
  lastActivity: { at: number; experimentName: string } | null;
}

/**
 * The one status a set of runs reads as: work that stopped without its result
 * first, then work in flight, then what is settled. No run is "not started".
 */
export const rollupStatus = (statuses: readonly string[]): StatusKey => {
  const keys = statuses.map((status) => normalizeStatus(status));
  const has = (key: StatusKey): boolean => keys.includes(key);
  if (has("failed")) return "failed";
  if (has("interrupted")) return "interrupted";
  if (has("running") || has("finalizing")) return "running";
  if (has("queued")) return "queued";
  if (has("succeeded")) return "succeeded";
  if (has("cancelled")) return "cancelled";
  return "pending";
};

const instants = (
  rows: readonly WorkspaceRunRow[],
  pick: (execution: WorkspaceExecutionRow) => (string | null)[],
): number[] =>
  rows.flatMap((run) =>
    run.executions.flatMap((execution) =>
      pick(execution).flatMap((value) => {
        const at = parseInstant(value);
        return at === null ? [] : [at];
      }),
    ),
  );

const least = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((left, right) => Math.min(left, right));
const most = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((left, right) => Math.max(left, right));

const factsOf = (
  experiment: ExperimentInput,
  rows: readonly WorkspaceRunRow[],
): ExperimentFacts => {
  const statuses = rows.map((run) => runPresentationStatus(run));
  const counts = countStatuses(statuses);
  const durations = durationPointsOf(rows);
  return {
    id: experiment.id,
    name: experiment.name,
    status: rollupStatus(statuses),
    counts,
    runCount: rows.length,
    doneCount: counts.succeeded,
    wallSeconds:
      durations.length === 0 ? null : durations.reduce((sum, point) => sum + point.seconds, 0),
    finishedRuns: durations.length,
    startedAt: least(instants(rows, (execution) => [execution.startedAt])),
    finishedAt: most(instants(rows, (execution) => [execution.finishedAt])),
    // The same instant the run page shows: a live attempt's newest task
    // event or metric record, else when an attempt started or finished.
    lastActivityAt: most(
      instants(rows, (execution) => [
        execution.startedAt,
        execution.finishedAt,
        execution.lastActivityAt ?? null,
      ]),
    ),
    active: statuses.some((status) => isActiveStatus(status)),
    workflowKind: experiment.workflowKind ?? null,
  };
};

/** The project's experiments, in their own order, each with the facts of its runs. */
export const projectFactsOf = (
  experiments: readonly ExperimentInput[],
  rows: readonly WorkspaceRunRow[],
): ProjectFacts => {
  const facts = experiments.map((experiment) =>
    factsOf(
      experiment,
      rows.filter((run) => run.experimentId === experiment.id),
    ),
  );
  const statuses = rows.map((run) => runPresentationStatus(run));
  const counts = countStatuses(statuses);
  const walls = facts.flatMap((fact) => (fact.wallSeconds === null ? [] : [fact.wallSeconds]));
  const latest = facts
    .filter((fact) => fact.lastActivityAt !== null)
    .sort((left, right) => (right.lastActivityAt ?? 0) - (left.lastActivityAt ?? 0))[0];
  return {
    experiments: facts,
    status: rollupStatus(statuses),
    counts,
    runCount: rows.length,
    doneCount: counts.succeeded,
    wallSeconds: walls.length === 0 ? null : walls.reduce((sum, value) => sum + value, 0),
    finishedRuns: facts.reduce((sum, fact) => sum + fact.finishedRuns, 0),
    activeExperiments: facts.filter((fact) => fact.active).length,
    attentionExperiments: facts.filter((fact) => needsAttention(fact.status)).length,
    lastActivity:
      latest && latest.lastActivityAt !== null
        ? { at: latest.lastActivityAt, experimentName: latest.name }
        : null,
  };
};

const count = (value: number, noun: readonly [string, string]): string =>
  `${value} ${value === 1 ? noun[0] : noun[1]}`;

const EXPERIMENT = ["experiment", "experiments"] as const;
const RUN = ["run", "runs"] as const;

// ── Overview: tiles ──────────────────────────────────────────────────────────

const statusCaption = (facts: ProjectFacts): string => {
  const total = facts.experiments.length;
  if (facts.activeExperiments > 0) {
    return `${facts.activeExperiments} of ${count(total, EXPERIMENT)} active`;
  }
  if (facts.attentionExperiments > 0) {
    const verb = facts.attentionExperiments === 1 ? "needs" : "need";
    return `${facts.attentionExperiments} of ${count(total, EXPERIMENT)} ${verb} attention`;
  }
  return count(total, EXPERIMENT);
};

/** Status · Progress · Wall time · Last activity. */
export const overviewTilesOf = (
  facts: ProjectFacts,
  relative: (iso: string) => string = formatRelative,
): OverviewTile[] => [
  {
    key: "status",
    label: "Status",
    value: statusWord(facts.status),
    status: facts.status,
    caption: statusCaption(facts),
  },
  {
    key: "progress",
    label: "Progress",
    value: `${facts.doneCount} of ${facts.runCount}`,
    unit: "runs",
    caption: `across ${count(facts.experiments.length, EXPERIMENT)}`,
  },
  {
    key: "wall",
    label: "Wall time",
    value: facts.wallSeconds === null ? "—" : formatDuration(facts.wallSeconds),
    caption:
      facts.finishedRuns === 0 ? "no finished runs" : `${count(facts.finishedRuns, RUN)} finished`,
  },
  {
    key: "activity",
    label: "Last activity",
    value: facts.lastActivity ? relative(new Date(facts.lastActivity.at).toISOString()) : "—",
    ...(facts.lastActivity ? { instant: new Date(facts.lastActivity.at).toISOString() } : {}),
    caption: facts.lastActivity ? facts.lastActivity.experimentName : "nothing has run",
  },
];

/** The four tiles while the run inventory has not answered: labels, no numbers. */
export const pendingTiles = (): OverviewTile[] =>
  ["Status", "Progress", "Wall time", "Last activity"].map((label) => ({
    key: label,
    label,
    value: "…",
  }));

// ── Overview: timeline ───────────────────────────────────────────────────────

export interface ExperimentSpan {
  id: string;
  label: string;
  detail: string;
  start: number | null;
  /** Null while a run of the experiment is still going. */
  end: number | null;
  status: ChartGroupId | null;
}

/** One row per experiment that has runs: its earliest start to its latest finish. */
export const experimentSpansOf = (facts: ProjectFacts): ExperimentSpan[] =>
  facts.experiments
    .filter((fact) => fact.runCount > 0)
    .map((fact) => ({
      id: fact.id,
      label: fact.name,
      detail: count(fact.runCount, RUN),
      start: fact.startedAt,
      end: fact.active
        ? null
        : fact.startedAt === null
          ? fact.finishedAt
          : Math.max(fact.startedAt, fact.finishedAt ?? fact.startedAt),
      status: chartGroupOf(fact.status),
    }));

// ── Overview: attention ──────────────────────────────────────────────────────

export interface AttentionFact {
  key: string;
  runId: string;
  experimentId: string;
  /** "<experiment> · <run title>". */
  title: string;
  reason: string;
  status: StatusKey;
}

const inOrder = (run: WorkspaceRunRow): WorkspaceExecutionRow[] =>
  [...run.executions].sort(
    (left, right) =>
      (parseInstant(left.createdAt) ?? 0) - (parseInstant(right.createdAt) ?? 0) ||
      left.executionId.localeCompare(right.executionId),
  );

const STOPPED: readonly (ChartGroupId | null)[] = ["failed", "interrupted", "cancelled"];

const firstLine = (text: string | null | undefined): string | null =>
  text
    ?.split("\n")
    .find((line) => line.trim())
    ?.trim() ?? null;

/**
 * Runs whose latest attempt needs a person, then runs that got there only after
 * an earlier attempt failed or was cancelled. The reason is the run's error
 * when the snapshot has it, else its attempts in order ("e01 failed, e02 succeeded").
 */
export const attentionOf = (
  rows: readonly WorkspaceRunRow[],
  errors: ReadonlyMap<string, string | null | undefined> = new Map(),
): AttentionFact[] =>
  rows
    .flatMap((run) => {
      const attempts = inOrder(run);
      const latest = runPresentationStatus(run);
      const urgent = needsAttention(latest);
      const earlier = attempts
        .slice(0, -1)
        .find((attempt) => STOPPED.includes(chartGroupOf(attempt.status)));
      if (!urgent && !earlier) return [];
      const trail = attempts
        .map((attempt) => `${attempt.executionId} ${statusWord(attempt.status).toLowerCase()}`)
        .join(", ");
      const at =
        most(instants([run], (execution) => [execution.startedAt, execution.finishedAt])) ?? 0;
      return [
        {
          urgent,
          at,
          fact: {
            key: `${run.workspaceKey}:${run.id}`,
            runId: run.id,
            experimentId: run.experimentId,
            title: `${run.experimentName || run.experimentId} · ${runLabel(run)}`,
            reason: (urgent ? firstLine(errors.get(run.id)) : null) ?? trail,
            status: urgent ? latest : normalizeStatus(earlier?.status),
          },
        },
      ];
    })
    .sort((left, right) => Number(right.urgent) - Number(left.urgent) || right.at - left.at)
    .map((entry) => entry.fact);

// ── Experiments tab ──────────────────────────────────────────────────────────

export interface ExperimentExploreItem extends ExploreItem {
  status: StatusKey;
  runCount: number;
}

/** The colour an experiment has in the list and in the plots: its status colour. */
export const experimentSwatch = (status: string): string => toneColor(statusSpec(status).tone);

/** One Explore item per experiment, grouped by its status word. */
export const exploreItemsOf = (facts: ProjectFacts): ExperimentExploreItem[] =>
  facts.experiments.map((fact) => ({
    id: fact.id,
    label: fact.name,
    group: statusWord(fact.status),
    facets: {
      status: fact.status,
      ...(fact.workflowKind ? { workflow: fact.workflowKind } : {}),
    },
    status: fact.status,
    runCount: fact.runCount,
  }));

const valuesOf = (items: readonly ExploreItem[], key: string): string[] => [
  ...new Set(items.flatMap((item) => (item.facets[key] === undefined ? [] : [item.facets[key]]))),
];

/** Status always; workflow kind when an experiment declares one. */
export const exploreFacetsOf = (items: readonly ExploreItem[]): ExploreFacet[] => {
  const kinds = valuesOf(items, "workflow");
  return [
    {
      key: "status",
      label: "Status",
      values: valuesOf(items, "status").map((value) => ({
        value,
        label: statusWord(value),
        swatch: experimentSwatch(value),
      })),
    },
    ...(kinds.length > 0
      ? [{ key: "workflow", label: "Workflow", values: kinds.map((value) => ({ value })) }]
      : []),
  ];
};

/** Wall time per experiment, for the experiments that have a finished run. */
export const wallBarsOf = (facts: readonly ExperimentFacts[]): CountBar[] =>
  facts.flatMap((fact) =>
    fact.wallSeconds === null
      ? []
      : [
          {
            key: fact.id,
            label: fact.name,
            value: fact.wallSeconds,
            readout: formatDuration(fact.wallSeconds),
            tip: `${fact.name} · ${formatDuration(fact.wallSeconds)} over ${count(fact.finishedRuns, RUN)}`,
          },
        ],
  );

const HOUR = 60 * 60 * 1000;

/**
 * Attempts started and finished over the span the given runs cover — from their
 * first start to their last instant, not to now, so an old project is not a
 * flat line. Null when no attempt has started.
 */
export const activityOf = (
  rows: readonly WorkspaceRunRow[],
  buckets = 24,
): { buckets: TimeBucket[]; window: { from: number; to: number } } | null => {
  const all = instants(rows, (execution) => [execution.startedAt, execution.finishedAt]);
  const from = least(all);
  const last = most(all);
  if (from === null || last === null) return null;
  const to = Math.max(last, from + HOUR);
  const events = rows.flatMap((run) =>
    run.executions.map((execution) => ({
      startedAt: parseInstant(execution.startedAt),
      finishedAt: parseInstant(execution.finishedAt),
      outcome: chartGroupOf(execution.status),
    })),
  );
  return { buckets: timeBuckets(events, to, to - from, buckets), window: { from, to } };
};

// ── Knowledge tab ────────────────────────────────────────────────────────────

/**
 * The documents that live in the project: hosted on the project, on one of its
 * experiments, or on one of its runs. Hosts are matched on the paths the server
 * reported for those entities; no path is composed.
 */
export const projectDocsOf = <T extends { hostPath?: string }>(
  notes: readonly T[],
  hostPaths: Iterable<string>,
): T[] => {
  const hosts = new Set([...hostPaths].filter(Boolean));
  return notes.filter((note) => hosts.has(note.hostPath ?? ""));
};
