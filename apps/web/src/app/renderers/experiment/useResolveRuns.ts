/**
 * Mark runs resolved, or open again (`POST` / `DELETE …/runs/{id}/resolve`).
 * A resolved run leaves the open-attention set, so Needs attention, the tree
 * badge and the status bar all drop it; its status glyph stays. Both caches
 * that count the set are invalidated and the snapshot is reloaded.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { runsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import { runKeys } from "@/app/state/entityQueries";
import { toast } from "@/components/ui/toast";

export interface ResolveTarget {
  projectId: string;
  experimentId: string;
  id: string;
}

export const useResolveRuns = (onChanged: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ runs, undo }: { runs: readonly ResolveTarget[]; undo?: boolean }) => {
      const failures: string[] = [];
      for (const run of runs) {
        try {
          if (undo) await runsApi.reopenRun(run.projectId, run.experimentId, run.id);
          else await runsApi.resolveRun(run.projectId, run.experimentId, run.id);
        } catch (error) {
          failures.push(apiErrorMessage(error, "failed"));
        }
      }
      return { count: runs.length, failures, undo: Boolean(undo) };
    },
    onSuccess: ({ count, failures, undo }) => {
      if (failures.length > 0) {
        toast.error(
          `${failures.length} of ${count} could not be ${undo ? "reopened" : "marked resolved"}.`,
          failures.join("\n"),
        );
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspace-runs"] });
      void queryClient.invalidateQueries({ queryKey: runKeys.all });
      onChanged();
    },
  });
};
