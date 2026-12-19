// ─────────────────────────────────────────────────────────────────────────────
// The experiment Overview as data, derived without React: the four readouts,
// the outcome bar by status, Needs attention (the open set, split by whether a
// rerun superseded the run), run groups by kind, and the recent runs.
// ─────────────────────────────────────────────────────────────────────────────

import {
  byFinishedDesc,
  type FactRun,
  naturalCompare,
  type RunFacts,
  runFacts,
} from "@/app/renderers/experiment/runFacts";
import { isActiveStatus, RUN_STATUSES, type RunStatus } from "@/app/status/vocabulary";
import { formatDuration, formatJobRange, jobIdsOf } from "@/lib/format";

const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

export interface Readout {
  key: "runs" | "now" | "wall" | "activity";
  label: string;
  value: string;
  caption: string;
  /** A time readout's instant (epoch ms); the page prints it relative. */
  at?: number;
}

/** Runs · Now · Wall time · Last activity. */
export const readouts = (facts: readonly RunFacts[]): Readout[] => {
  const kinds = new Set(facts.map((fact) => fact.kind).filter(Boolean));
  const running = facts.filter((fact) => fact.status === "running").length;
  const queued = facts.filter((fact) => fact.status === "queued").length;
  const timed = facts.filter((fact) => fact.seconds !== null);
  const wall = timed.reduce((sum, fact) => sum + (fact.seconds ?? 0), 0);
  const latest = [...facts].sort(byFinishedDesc)[0];
  return [
    {
      key: "runs",
      label: "Runs",
      value: String(facts.length),
      caption: kinds.size > 0 ? plural(kinds.size, "kind") : "",
    },
    {
      key: "now",
      label: "Now",
      value: running > 0 ? "Running" : queued > 0 ? "Queued" : "Idle",
      caption: `${running} running · ${queued} queued`,
    },
    {
      key: "wall",
      label: "Wall time",
      value: timed.length > 0 ? formatDuration(wall) : "",
      caption: timed.length > 0 ? `sum of ${plural(timed.length, "run duration")}` : "",
    },
    {
      key: "activity",
      label: "Last activity",
      value: "",
      caption: latest ? latest.label : "",
      ...(latest?.finished != null ? { at: latest.finished } : {}),
    },
  ];
};

export interface OutcomeSegment {
  status: RunStatus;
  count: number;
}

/** The runs by the status they show, in canonical order; absent states left out. */
export const outcomeSegments = (facts: readonly RunFacts[]): OutcomeSegment[] =>
  RUN_STATUSES.map((status) => ({
    status,
    count: facts.filter((fact) => fact.status === status).length,
  })).filter((segment) => segment.count > 0);

export interface RerunModel {
  runId: string;
  jobId: string;
  status: string;
  /** "succeeded, 5 h 8 m" or "stopped at step 100 000, eval F RMSE 348 meV/Å" (caller adds the result). */
  duration: string;
}

export interface AttentionItem {
  facts: RunFacts;
  rerun: RerunModel | null;
}

export interface AttentionModel {
  /** Open and not superseded: someone has to look. */
  open: AttentionItem[];
  /** Open, but a rerun of the same system and kind has finished. */
  superseded: AttentionItem[];
  /** Marked resolved: listed only on "Show resolved". */
  resolved: AttentionItem[];
  /** Everything in the open set: what the header, tree badge and status bar count. */
  openCount: number;
}

export const attentionModel = (facts: readonly RunFacts[]): AttentionModel => {
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const item = (fact: RunFacts): AttentionItem => {
    const by = fact.run.supersededBy;
    if (!by) return { facts: fact, rerun: null };
    const rerun = byId.get(by.runId);
    return {
      facts: fact,
      rerun: {
        runId: by.runId,
        jobId: rerun?.jobId || formatJobRange(jobIdsOf(by.jobLabel)),
        status: rerun?.status ?? by.status,
        duration: rerun ? formatDuration(rerun.seconds) : "",
      },
    };
  };
  const ordered = [...facts].sort(byFinishedDesc);
  const open = ordered.filter((fact) => fact.open).map(item);
  const resolved = ordered
    .filter((fact) => !fact.open && fact.run.attention === "resolved")
    .map(item);
  return {
    open: open.filter((entry) => entry.rerun === null),
    superseded: open.filter((entry) => entry.rerun !== null),
    resolved,
    openCount: open.length,
  };
};

export interface RunGroup {
  kind: string;
  count: number;
  statuses: OutcomeSegment[];
  /** The group's newest activity, epoch ms. */
  at: number | null;
}

/** Runs grouped by their `kind` parameter (or "other"), largest group first. */
export const runGroups = (facts: readonly RunFacts[]): RunGroup[] => {
  const groups = new Map<string, RunFacts[]>();
  for (const fact of facts) {
    const kind = fact.kind ?? "other";
    groups.set(kind, [...(groups.get(kind) ?? []), fact]);
  }
  return [...groups]
    .map(([kind, members]) => ({
      kind,
      count: members.length,
      statuses: outcomeSegments(members),
      at: [...members].sort(byFinishedDesc)[0]?.finished ?? null,
    }))
    .sort((a, b) => b.count - a.count || naturalCompare(a.kind, b.kind));
};

/** The newest `limit` runs, live ones first. */
export const recentRuns = (facts: readonly RunFacts[], limit = 5): RunFacts[] =>
  [...facts]
    .sort(
      (a, b) =>
        Number(isActiveStatus(b.status)) - Number(isActiveStatus(a.status)) || byFinishedDesc(a, b),
    )
    .slice(0, limit);

export const factsOf = (runs: readonly FactRun[], now = Date.now()): RunFacts[] =>
  runs.map((run) => runFacts(run, now));
