import { toast } from "@/components/ui/toast";
/**
 * Cancel one attempt, after asking. One path for every place that offers it
 * (the run page toolbar, the Preview's primary action).
 */

import { runsApi } from "@/api";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import type { UseConfirmReturn } from "@/components/ConfirmDialog";
import { canCancel } from "./runLifecycle";

export const confirmAndStopExecution = async ({
  run,
  execution,
  confirm,
  onStopped,
}: {
  run: Pick<RunSummary, "projectId" | "experimentId" | "id">;
  execution: Pick<ExecutionRecordSummary, "executionId" | "status">;
  confirm: UseConfirmReturn["confirm"];
  onStopped: () => void;
}): Promise<void> => {
  if (!canCancel(execution.status)) return;
  const confirmed = await confirm({
    title: `Cancel ${execution.executionId}?`,
    description:
      "molab cancels the attempt and its scheduler job. Keep running leaves it as it is.",
    confirmLabel: `Cancel ${execution.executionId}`,
    cancelLabel: "Keep running",
    destructive: true,
  });
  if (!confirmed) return;
  try {
    await runsApi.cancelExecution(run.projectId, run.experimentId, run.id, execution.executionId);
    onStopped();
  } catch (error) {
    toast.error(
      `Could not cancel ${execution.executionId}.`,
      error instanceof Error ? error.message : String(error),
    );
  }
};
