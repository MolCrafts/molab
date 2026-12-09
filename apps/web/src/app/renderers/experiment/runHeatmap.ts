// The status heatmap of a two-parameter sweep, laid out without React: one
// column per value of one parameter, one row per value of the other, and in
// each cell the runs at that combination.

import {
  axisToken,
  hasEarlierTrouble,
  type ParameterAxis,
} from "@/app/renderers/experiment/experimentRuns";
import { runLabel } from "@/app/runs/runTitle";
import { normalizeStatus, type StatusKey } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";

export type HeatmapRun = Pick<
  RunSummary,
  "id" | "name" | "title" | "status" | "parameters" | "executionHistory"
>;

export interface HeatmapCell {
  row: string;
  column: string;
  /** The runs at this combination, the one the cell opens first. Empty: no run was made here. */
  runIds: string[];
  /** The title of the run the cell opens. */
  title: string | null;
  /** The status the cell is coloured by: the first of `SEVERITY` any of its runs has. */
  status: StatusKey | null;
  /** A run here has an earlier attempt that failed, was cancelled or was interrupted. */
  retried: boolean;
}

export interface HeatmapLayout {
  rowKey: string;
  columnKey: string;
  rows: string[];
  columns: string[];
  /** `cells[row][column]`, in the order of `rows` and `columns`. */
  cells: HeatmapCell[][];
  /** Runs that set neither or only one of the two parameters and have no cell. */
  unplaced: number;
}

/** Which status a cell holding several runs shows: the one that most needs a look. */
const SEVERITY: readonly StatusKey[] = [
  "failed",
  "interrupted",
  "running",
  "finalizing",
  "queued",
  "pending",
  "cancelled",
  "succeeded",
  "cached",
  "attention",
  "draft",
  "unknown",
];

/**
 * Columns take the axis with more values (a sweep is usually wider than it is
 * tall and a card scrolls sideways); ties keep the order the axes came in.
 */
export const heatmapLayout = (
  runs: readonly HeatmapRun[],
  first: ParameterAxis,
  second: ParameterAxis,
): HeatmapLayout => {
  const [columnAxis, rowAxis] =
    second.values.length > first.values.length ? [second, first] : [first, second];
  const rows = rowAxis.values.map((value) => value.token);
  const columns = columnAxis.values.map((value) => value.token);
  const placed = new Map<string, HeatmapRun[]>();
  let unplaced = 0;
  for (const run of runs) {
    const row = axisToken(run, rowAxis.key);
    const column = axisToken(run, columnAxis.key);
    if (row === null || column === null) {
      unplaced += 1;
      continue;
    }
    const spot = `${row}\u0000${column}`;
    placed.set(spot, [...(placed.get(spot) ?? []), run]);
  }
  const rank = (run: HeatmapRun): number => SEVERITY.indexOf(normalizeStatus(run.status));
  const cells = rows.map((row) =>
    columns.map((column): HeatmapCell => {
      const here = [...(placed.get(`${row}\u0000${column}`) ?? [])].sort(
        (left, right) => rank(left) - rank(right),
      );
      const lead = here[0];
      return {
        row,
        column,
        runIds: here.map((run) => run.id),
        title: lead ? runLabel(lead) : null,
        status: lead ? normalizeStatus(lead.status) : null,
        retried: here.some(hasEarlierTrouble),
      };
    }),
  );
  return { rowKey: rowAxis.key, columnKey: columnAxis.key, rows, columns, cells, unplaced };
};
