/** The workspace Runs table as data: its scope columns, its groups and its URL sort. Pure. */

import type { RunsSort } from "@/app/renderers/experiment/RunsTable";
import { naturalCompare, type RunFacts } from "@/app/renderers/experiment/runFacts";
import { type RunColumn, runColumns } from "@/app/renderers/experiment/runsTableModel";
import { CHART_GROUPS } from "@/app/status/vocabulary";
import { type ArrayFilterKey, setFinished, toggleArrayFilter } from "./filterParams";
import { runExecutorFacet } from "./projections";
import type { WorkspaceRunRow, WorkspaceRunsFilters } from "./types";

export type RowOf = (fact: RunFacts) => WorkspaceRunRow | undefined;

/** What runs can be grouped by here, as the menu words it. */
export const RUN_GROUPS = ["Experiment", "Project"] as const;
export type RunGroup = (typeof RUN_GROUPS)[number];

const experimentOf = (row: WorkspaceRunRow | undefined): string =>
  row ? row.experimentName || row.experimentId : "";
const projectOf = (row: WorkspaceRunRow | undefined): string =>
  row ? row.projectName || row.projectId : "";
const targetOf = (row: WorkspaceRunRow | undefined): string =>
  row ? (runExecutorFacet(row, "target")[0] ?? row.targetHint ?? "") : "";

/** Experiment, project and target, then the columns of every Runs table. */
export const workspaceRunColumns = (facts: readonly RunFacts[], rowOf: RowOf): RunColumn[] => {
  const projects = new Set(facts.map((fact) => rowOf(fact)?.projectId));
  const column = (id: string, label: string, text: (fact: RunFacts) => string, shown: boolean) => ({
    id,
    label,
    numeric: false,
    shown,
    value: (fact: RunFacts) => text(fact) || null,
    text,
  });
  return [
    column("experiment", "Experiment", (fact) => experimentOf(rowOf(fact)), true),
    // One project would say the same on every row.
    column("project", "Project", (fact) => projectOf(rowOf(fact)), projects.size > 1),
    column("target", "Target", (fact) => targetOf(rowOf(fact)), false),
    // The scope columns take the width a job id has in an experiment.
    ...runColumns(facts, [], new Map(), new Set()).map((own) =>
      own.id === "job" ? { ...own, shown: false } : own,
    ),
  ];
};

/** The runs by experiment or project, in name order; the runs of a group keep theirs. */
export const groupByScope = (
  facts: readonly RunFacts[],
  by: RunGroup,
  rowOf: RowOf,
): { title: string; facts: RunFacts[] }[] => {
  const groups = new Map<string, { title: string; facts: RunFacts[] }>();
  for (const fact of facts) {
    const row = rowOf(fact);
    const [key, title] =
      by === "Project"
        ? [row?.projectId ?? "", projectOf(row)]
        : [`${row?.projectId}/${row?.experimentId}`, experimentOf(row)];
    groups.set(key, { title, facts: [...(groups.get(key)?.facts ?? []), fact] });
  }
  const found = [...groups.values()];
  const titles = found.map(({ title }) => title);
  return found
    .map((entry) =>
      // Two projects can each have an experiment of one name.
      titles.filter((title) => title === entry.title).length > 1 && entry.facts[0]
        ? { ...entry, title: `${projectOf(rowOf(entry.facts[0]))} / ${entry.title}` }
        : entry,
    )
    .sort((a, b) => naturalCompare(a.title, b.title));
};

/** Newest first. */
const DEFAULT_SORT: RunsSort = { id: "started", desc: true };

export const parseSort = (raw: string | null): RunsSort => {
  const match = /^(.+):(asc|desc)$/.exec(raw ?? "");
  return match?.[1] ? { id: match[1], desc: match[2] === "desc" } : DEFAULT_SORT;
};

export const sortParam = ({ id, desc }: RunsSort): string => `${id}:${desc ? "desc" : "asc"}`;

export interface FilterPick {
  key: string;
  label: string;
  remove: (filters: WorkspaceRunsFilters) => WorkspaceRunsFilters;
}

/** What the side bar narrows by now, one pick each. */
export const filterPicks = (
  filters: WorkspaceRunsFilters,
  rows: readonly WorkspaceRunRow[],
): FilterPick[] => {
  const projects = new Map(rows.map((row) => [row.projectId, projectOf(row)]));
  const experiments = new Map(rows.map((row) => [row.experimentId, experimentOf(row)]));
  const statuses = new Map<string, string>(CHART_GROUPS.map(({ id, label }) => [id, label]));
  const picks = (key: ArrayFilterKey, names?: ReadonlyMap<string, string>): FilterPick[] =>
    (filters[key] ?? []).map((value) => ({
      key: `${key}:${value}`,
      label: names?.get(value) ?? value,
      remove: (current) => toggleArrayFilter(current, key, value),
    }));
  return [
    ...picks("status", statuses),
    ...picks("projectId", projects),
    ...picks("experimentId", experiments),
    ...picks("target"),
    ...picks("backend"),
    ...picks("cluster"),
    ...(filters.finished
      ? [
          {
            key: "finished",
            label: filters.finished === "24h" ? "Last 24 hours" : "Last 7 days",
            remove: (current: WorkspaceRunsFilters) => setFinished(current, null),
          },
        ]
      : []),
  ];
};
