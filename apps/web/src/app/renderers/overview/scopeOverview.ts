/**
 * What the Overview of a project or an experiment says about its runs, as
 * data: the lines that need a person, compute time, an estimate of the time
 * left, and the runs grouped by one parameter. Pure.
 */

import { byTellingApart } from "@/app/renderers/entityWorkbenchData";
import {
  isJobKey,
  type ParameterKey,
  parameterKeys,
  parameterRuns,
} from "@/app/renderers/experiment/experimentParamsModel";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import type { StatusKey } from "@/app/status/vocabulary";

const UNFINISHED: readonly StatusKey[] = ["running", "queued", "none"];

export const endedCount = (facts: readonly RunFacts[]): number =>
  facts.filter((fact) => !UNFINISHED.includes(fact.status)).length;

/** Every attempt's run time, summed; null when nothing started. */
export const computeSeconds = (facts: readonly RunFacts[]): number | null => {
  const timed = facts.flatMap((fact) => (fact.seconds === null ? [] : [fact.seconds]));
  return timed.length > 0 ? timed.reduce((sum, seconds) => sum + seconds, 0) : null;
};

/** The median run time of the runs that went to their end (succeeded or stopped at the limit). */
export const medianSeconds = (facts: readonly RunFacts[]): number | null => {
  const times = facts
    .filter((fact) => fact.status === "succeeded" || fact.status === "stopped")
    .flatMap((fact) => (fact.seconds === null ? [] : [fact.seconds]))
    .sort((a, b) => a - b);
  if (times.length === 0) return null;
  const middle = (times.length - 1) / 2;
  return ((times[Math.floor(middle)] ?? 0) + (times[Math.ceil(middle)] ?? 0)) / 2;
};

/**
 * Seconds until the runs in flight and the ones not started are done, at the
 * present number of parallel runs, each taking the median of its experiment.
 * Null when nothing runs, or when an experiment has no finished run to go by.
 */
export const timeLeft = (facts: readonly RunFacts[]): number | null => {
  const experiments = new Map<string, RunFacts[]>();
  for (const fact of facts) {
    const id = fact.run.experimentId;
    experiments.set(id, [...(experiments.get(id) ?? []), fact]);
  }
  const running = facts.filter((fact) => fact.status === "running").length;
  if (running === 0) return null;
  let work = 0;
  let longest = 0;
  for (const members of experiments.values()) {
    const unfinished = members.filter((fact) => UNFINISHED.includes(fact.status));
    if (unfinished.length === 0) continue;
    const median = medianSeconds(members);
    if (median === null) return null;
    for (const fact of unfinished) {
      const left = Math.max(0, median - (fact.status === "running" ? (fact.seconds ?? 0) : 0));
      work += left;
      longest = Math.max(longest, left);
    }
  }
  return work > 0 ? Math.max(work / running, longest) : null;
};

export type AttentionStatus = "failed" | "interrupted" | "stopped";

export interface AttentionGroup {
  status: AttentionStatus;
  facts: RunFacts[];
}

/**
 * The runs a person has to decide about: failed and interrupted ones nobody
 * resolved, and stopped ones no later run replaced.
 */
export const attentionGroups = (facts: readonly RunFacts[]): AttentionGroup[] =>
  (["failed", "interrupted", "stopped"] as const)
    .map((status) => ({
      status,
      facts: facts.filter(
        (fact) =>
          fact.status === status && (status === "stopped" ? !fact.run.supersededBy : fact.open),
      ),
    }))
    .filter((group) => group.facts.length > 0);

/** The parameters that differ between the runs, in reading order; a job's own id is not one. */
export const varyingParameters = (facts: readonly RunFacts[]): ParameterKey[] =>
  parameterKeys(parameterRuns(facts))
    .filter((entry) => entry.spread === "varies" && !isJobKey(entry.key))
    .map((entry) => ({ entry, key: entry.key, count: entry.values.length }))
    .sort(byTellingApart)
    .map(({ entry }) => entry);

/** The varying parameters whose values several runs share, so counting by them says something. */
export const groupingParameters = (facts: readonly RunFacts[]): ParameterKey[] =>
  varyingParameters(facts).filter((entry) => entry.values.length * 2 <= entry.runs.length);
