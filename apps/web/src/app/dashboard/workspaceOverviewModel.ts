/** The workspace Overview as data: its runs by project and by where they ran. Pure. */

import { countsOf, type StatusCount } from "@/app/components/entity/view";
import { computeSeconds, endedCount } from "@/app/renderers/overview/scopeOverview";
import { latestActivity } from "@/app/renderers/project/projectExperimentsModel";
import { runExecutorFacet } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { workspaceFacts } from "@/app/runs/workspaceFacts";
import type { ProjectSummary } from "@/app/types";
import { attemptsSeconds } from "@/lib/format";

export interface ProjectRow {
  project: ProjectSummary;
  experiments: number;
  counts: StatusCount[];
  runs: number;
  ended: number;
  running: boolean;
  computeSeconds: number | null;
  lastActivity: number | null;
}

/** Two workspaces can serve projects of one id; without a key there is one workspace. */
const belongsTo = (run: WorkspaceRunRow, project: ProjectSummary): boolean =>
  run.projectId === project.id &&
  (!project.workspaceKey || !run.workspaceKey || run.workspaceKey === project.workspaceKey);

export const projectRows = (
  projects: readonly ProjectSummary[],
  runs: readonly WorkspaceRunRow[],
  now: number,
): ProjectRow[] =>
  projects.map((project) => {
    const rows = runs.filter((run) => belongsTo(run, project));
    const facts = workspaceFacts(rows, now);
    return {
      project,
      experiments: project.experimentCount ?? new Set(rows.map((run) => run.experimentId)).size,
      counts: countsOf(facts.map((fact) => fact.status)),
      runs: rows.length,
      ended: endedCount(facts),
      running: facts.some((fact) => fact.status === "running"),
      computeSeconds: computeSeconds(facts),
      lastActivity: latestActivity(rows),
    };
  });

export interface TargetRow {
  target: string;
  /** Runs with an attempt there, by their status now. */
  counts: StatusCount[];
  /** What the attempts there took, not those the same runs made elsewhere. */
  computeSeconds: number | null;
}

export const targetRows = (runs: readonly WorkspaceRunRow[], now: number): TargetRow[] => {
  const targets = [...new Set(runs.flatMap((run) => runExecutorFacet(run, "target")))].sort();
  return targets.map((target) => {
    const there = runs.filter((run) => runExecutorFacet(run, "target").includes(target));
    const attempts = there
      .flatMap((run) => run.executions)
      .filter((attempt) => attempt.backendMetadata.target === target);
    return {
      target,
      counts: countsOf(workspaceFacts(there, now).map((fact) => fact.status)),
      computeSeconds: attemptsSeconds(attempts, now),
    };
  });
};
