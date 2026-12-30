/** One contributed run view (MolPlot, MolVis, Molq) as a tab of the run page. */

import type { RunViewContribution } from "@molcrafts/molab-plugin";
import type { JSX } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { LazySurface } from "@/app/layout/LazySurface";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { matchesMatcher } from "@/lib/file-type-discovery";
import { useAttemptFiles } from "./RunFiles";
import { AttemptViewHost } from "./useRunViews";

export const RunPluginView = ({
  run,
  attempt,
  contribution,
  onOpenFile,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary | null;
  contribution: RunViewContribution;
  onOpenFile: (path: string) => void;
}): JSX.Element => {
  const { files, dir } = useAttemptFiles(run, attempt);
  if (!attempt) return <EmptyState title="No attempts yet" />;
  const View = contribution.Component;
  const { files: matcher } = contribution;
  const matched = files
    .map((file) => ({ ...file, type: "file" as const }))
    .filter((file) => matcher && matchesMatcher(matcher, file));
  return (
    <LazySurface
      suspense={false}
      resetKey={`${contribution.id}:${run.id}:${attempt.executionId}`}
      loadingTitle={`Loading ${contribution.label}…`}
    >
      <AttemptViewHost run={run} attempt={attempt} dir={dir} onOpenFile={onOpenFile}>
        {(runAttempt) => <View attempt={runAttempt} files={matched} />}
      </AttemptViewHost>
    </LazySurface>
  );
};
