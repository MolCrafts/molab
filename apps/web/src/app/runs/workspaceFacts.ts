/** Runs of every served workspace as the facts the views read. Pure. */

import { type RunFacts, runFacts } from "@/app/renderers/experiment/runFacts";
import { runSummaryFromRow } from "./projections";
import type { WorkspaceRunRow } from "./types";

/** A run's key across served workspaces. */
export const workspaceRunKey = (run: Pick<WorkspaceRunRow, "workspaceKey" | "id">): string =>
  `${run.workspaceKey}:${run.id}`;

/** What the views say about each run; a fact's id is the run's key across workspaces. */
export const workspaceFacts = (rows: readonly WorkspaceRunRow[], now: number): RunFacts[] =>
  rows.map((row) => ({ ...runFacts(runSummaryFromRow(row), now), id: workspaceRunKey(row) }));
