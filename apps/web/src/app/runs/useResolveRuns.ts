/**
 * Mark runs resolved, or open again (`POST` / `DELETE …/runs/{id}/resolve`):
 * the one resolve mutation of Needs attention and the run Overview. A
 * resolved run leaves the open-attention set, so Needs attention, the tree
 * badge and the status bar all drop it; its status glyph stays. Both caches
 * that count the set are invalidated and the snapshot is reloaded; the runs
 * the server answered with come back so a page can show them at once.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { runsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import type { RunResponse } from "@/api/generated/models/RunResponse";
import { runKeys } from "@/app/state/entityQueries";
import type { RunResolution } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { formatRelative } from "@/lib/format";

export interface ResolveTarget {
  projectId: string;
  experimentId: string;
  id: string;
}

export interface ResolveResult {
  count: number;
  failures: string[];
  undo: boolean;
  /** The server's answer for each run it changed. */
  answers: RunResponse[];
}

/** "Resolved by you, 2 h ago": without sign-in every UI resolve is the person at this UI. */
export const resolvedByLine = (resolution: RunResolution, now?: number): string => {
  const who =
    !resolution.resolvedBy || resolution.resolvedBy === "Molab UI" ? "you" : resolution.resolvedBy;
  return `Resolved by ${who}, ${formatRelative(resolution.resolvedAt, now)}`;
};

export const useResolveRuns = (onChanged: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      runs,
      undo,
    }: {
      runs: readonly ResolveTarget[];
      undo?: boolean;
    }): Promise<ResolveResult> => {
      const failures: string[] = [];
      const answers: RunResponse[] = [];
      for (const run of runs) {
        try {
          answers.push(
            undo
              ? await runsApi.reopenRun(run.projectId, run.experimentId, run.id)
              : await runsApi.resolveRun(run.projectId, run.experimentId, run.id),
          );
        } catch (error) {
          failures.push(apiErrorMessage(error, "failed"));
        }
      }
      return { count: runs.length, failures, undo: Boolean(undo), answers };
    },
    onSuccess: ({ count, failures, undo }) => {
      if (failures.length === 0) return;
      const verb = undo ? "reopened" : "marked resolved";
      toast.error(
        count === 1
          ? `The run could not be ${verb}.`
          : `${failures.length} of ${count} could not be ${verb}.`,
        failures.join("\n"),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspace-runs"] });
      void queryClient.invalidateQueries({ queryKey: runKeys.all });
      onChanged();
    },
  });
};
