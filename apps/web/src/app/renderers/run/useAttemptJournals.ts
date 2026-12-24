/** An attempt's task states, live, with those of the attempts whose results it may reuse. */

import { useQueries } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { lineageOf } from "@/app/renderers/run/runTasks";
import { executionJournalQueryOptions, journalRefetchInterval } from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { ui } from "@/lib/ui-tokens";
import { normalizeTaskGraph } from "@/plugins/workflow/flowgram-document";
import type { TaskGraphJson } from "@/plugins/workflow/task-graph-ir";

/** A clock that ticks while *live*. */
export const useNow = (live: boolean): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setNow(Date.now()), ui.timing.liveRefresh);
    return () => window.clearInterval(timer);
  }, [live]);
  return now;
};

export interface AttemptJournals {
  /** By attempt id; an attempt whose journal has not been read is absent. */
  graphs: ReadonlyMap<string, TaskGraphJson>;
  /** Of the attempt's own journal. */
  pending: boolean;
  error: Error | null;
}

const combine = (
  results: readonly { data?: unknown; isPending: boolean; error: Error | null }[],
): { journals: unknown[]; pending: boolean; error: Error | null } => ({
  journals: results.map((result) => result.data),
  pending: results[0]?.isPending ?? false,
  error: results[0]?.error ?? null,
});

export const useAttemptJournals = (
  run: Pick<RunSummary, "projectId" | "experimentId" | "id" | "executionHistory">,
  attempt: Pick<ExecutionRecordSummary, "executionId"> | null,
): AttemptJournals => {
  const lineage = useMemo(
    () => lineageOf(run.executionHistory, attempt?.executionId),
    [run.executionHistory, attempt?.executionId],
  );
  const { journals, pending, error } = useQueries({
    queries: lineage.map((item) => ({
      ...executionJournalQueryOptions(run.projectId, run.experimentId, run.id, item.executionId),
      refetchInterval: journalRefetchInterval(item.status),
    })),
    combine,
  });
  const graphs = useMemo(
    () =>
      new Map(
        lineage.flatMap((item, index): [string, TaskGraphJson][] => {
          const journal = journals[index];
          return journal
            ? [[item.executionId, normalizeTaskGraph(journal as Record<string, unknown>)]]
            : [];
        }),
      ),
    [lineage, journals],
  );
  return { graphs, pending, error };
};
