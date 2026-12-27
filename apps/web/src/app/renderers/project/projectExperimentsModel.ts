/**
 * The project's Experiments table as data: per experiment the parameters its
 * runs vary, how they ended, their compute time and its milestone. Pure.
 */

import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import type { StatusCount } from "@/app/components/entity/view";
import { countsOf } from "@/app/components/entity/view";
import {
  isJobKey,
  type ParameterKey,
  parameterKeys,
  parameterRuns,
} from "@/app/renderers/experiment/experimentParamsModel";
import { type RunFacts, runFacts } from "@/app/renderers/experiment/runFacts";
import {
  computeSeconds,
  endedCount,
  varyingParameters,
} from "@/app/renderers/overview/scopeOverview";
import { runSummaryFromRow } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary } from "@/app/types";
import { parseInstant } from "@/lib/format";

export type MilestoneState = "met" | "missed" | "open";

export interface ExperimentRow {
  experiment: ExperimentSummary;
  rows: WorkspaceRunRow[];
  facts: RunFacts[];
  counts: StatusCount[];
  ended: number;
  running: boolean;
  /** Keys that take several values, and keys every run gives the same one. */
  varies: ParameterKey[];
  fixed: ParameterKey[];
  computeSeconds: number | null;
  /** Null when no document of the experiment is a Milestone. */
  milestone: MilestoneState | null;
  lastActivity: number | null;
  /** The experiment's documents and those of its runs. */
  docs: NoteSummary[];
}

const milestoneOf = (docs: readonly NoteSummary[]): MilestoneState | null => {
  const states = docs.filter((doc) => doc.cls === "Milestone").map((doc) => doc.status);
  if (states.length === 0) return null;
  if (states.includes("missed")) return "missed";
  return states.every((state) => state === "met") ? "met" : "open";
};

/** When any attempt of the runs last moved; epoch ms. */
export const latestActivity = (rows: readonly WorkspaceRunRow[]): number | null => {
  const instants = rows
    .flatMap((run) => run.executions)
    .flatMap((attempt) => [attempt.startedAt, attempt.finishedAt, attempt.lastActivityAt])
    .flatMap((value) => parseInstant(value) ?? []);
  return instants.length > 0 ? Math.max(...instants) : null;
};

export const experimentRows = (
  experiments: readonly ExperimentSummary[],
  runs: readonly WorkspaceRunRow[],
  docs: readonly NoteSummary[],
  now: number,
): ExperimentRow[] =>
  experiments.map((experiment) => {
    const rows = runs.filter((run) => run.experimentId === experiment.id);
    const facts = rows.map((run) => runFacts(runSummaryFromRow(run), now));
    const keys = parameterKeys(parameterRuns(facts)).filter(({ key }) => !isJobKey(key));
    const own = docs.filter(
      ({ hostPath }) =>
        hostPath === experiment.path || Boolean(hostPath?.startsWith(`${experiment.path}/`)),
    );
    return {
      experiment,
      rows,
      facts,
      counts: countsOf(facts.map((fact) => fact.status)),
      ended: endedCount(facts),
      running: facts.some((fact) => fact.status === "running"),
      varies: varyingParameters(facts),
      fixed: keys.filter((entry) => entry.values.length === 1 && entry.runs.length === rows.length),
      computeSeconds: computeSeconds(facts),
      milestone: milestoneOf(own),
      lastActivity: latestActivity(rows),
      docs: own,
    };
  });

/** "temperature × density"; past three keys the rest are counted. */
export const variesText = (keys: readonly ParameterKey[]): string => {
  const named = keys.slice(0, 3).map((entry) => entry.key);
  const rest = keys.length - named.length;
  return `${named.join(" × ")}${rest > 0 ? ` and ${rest} more` : ""}`;
};
