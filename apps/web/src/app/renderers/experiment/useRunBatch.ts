/**
 * What a selection of runs can be told to do at once: run again, or be
 * deleted. Both ask first, report the runs the server refused, and reload.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { runsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import { ExecutionAttemptCreateRequest } from "@/api/generated/models/ExecutionAttemptCreateRequest";
import { attemptTarget } from "@/app/renderers/run/runStory";
import { runLabel } from "@/app/runs/runTitle";
import { runKeys } from "@/app/state/entityQueries";
import type { RunSummary } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";

const countRuns = (count: number): string => `${count} ${count === 1 ? "run" : "runs"}`;

const rerunOne = async (run: RunSummary): Promise<void> => {
  const latest = run.executionHistory.at(-1);
  const target = attemptTarget(latest);
  await runsApi.createExecution(run.projectId, run.experimentId, run.id, {
    mode: latest
      ? ExecutionAttemptCreateRequest.mode.RERUN
      : ExecutionAttemptCreateRequest.mode.INITIAL,
    ...(latest ? { basedOnExecutionId: latest.executionId } : {}),
    ...(target ? { target } : {}),
  });
};

const deleteOne = async (run: RunSummary): Promise<void> => {
  await runsApi.deleteRun(run.projectId, run.experimentId, run.id);
};

interface Batch {
  runs: readonly RunSummary[];
  each: (run: RunSummary) => Promise<void>;
  /** "started again", "deleted". */
  done: string;
}

/** One by one: the server says of each run why it kept it. */
const runBatch = async ({ runs, each }: Batch): Promise<string[]> => {
  const refused: string[] = [];
  for (const run of runs) {
    try {
      await each(run);
    } catch (error) {
      refused.push(`${runLabel(run)}: ${apiErrorMessage(error, "The server refused.")}`);
    }
  }
  return refused;
};

export const useRunBatch = (
  onChanged: () => void,
): {
  busy: boolean;
  rerun: (runs: readonly RunSummary[]) => Promise<void>;
  /** Resolves to whether the runs were asked to go. */
  remove: (runs: readonly RunSummary[]) => Promise<boolean>;
  dialog: ReactNode;
} => {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const batch = useMutation({
    mutationFn: runBatch,
    onSuccess: (refused, { runs, done }) => {
      const count = runs.length - refused.length;
      if (count > 0) toast.success(`${countRuns(count)} ${done}`);
      if (refused.length > 0)
        toast.error(`${countRuns(refused.length)} could not be ${done}.`, refused.join("\n"));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspace-runs"] });
      void queryClient.invalidateQueries({ queryKey: runKeys.all });
      onChanged();
    },
  });
  return {
    busy: batch.isPending,
    rerun: async (runs) => {
      const confirmed = await confirm({
        title: `Run ${countRuns(runs.length)} again?`,
        description: "Each starts a new attempt where its latest one ran.",
        confirmLabel: "Rerun",
      });
      if (confirmed) await batch.mutateAsync({ runs, each: rerunOne, done: "started again" });
    },
    remove: async (runs) => {
      const confirmed = await confirm({
        title: `Delete ${countRuns(runs.length)}?`,
        description:
          "Their attempts, logs and files are removed. A run that is still active, has registered products or is cited by a document is kept, and molab says why.",
        confirmLabel: "Delete",
        destructive: true,
      });
      if (confirmed) await batch.mutateAsync({ runs, each: deleteOne, done: "deleted" });
      return confirmed;
    },
    dialog,
  };
};
