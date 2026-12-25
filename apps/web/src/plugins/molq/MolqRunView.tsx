/**
 * Molq run view (L14 v6): files | the picked item | no style panel (nothing
 * to style). The files are the job itself, then the attempt's scheduler files
 * under `jobs/`. The job shows its verdict line, lifetime and submission
 * facts; a file shows its text. The attempt is the host's, never picked here.
 */
import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { DocumentTextRegular, OpenRegular } from "@fluentui/react-icons";
import type { RunViewProps } from "@molcrafts/molab-plugin";
import { useAttemptText, useOpenAttemptFile } from "@molcrafts/molab-plugin";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import type { RunViewFileItem, RunViewStateSpec } from "@/components/run/RunOutputView";
import { RunOutputFiles, RunOutputView } from "@/components/run/RunOutputView";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { formatBytes } from "@/lib/format-bytes";
import { ui } from "@/lib/ui-tokens";
import { executorText, isMolqExecutor, jobLabel, sortSchedulerFiles } from "./job";
import { MolqFileText } from "./MolqFileText";
import { MolqDuration, MolqJob, MolqVerdict } from "./MolqJob";
import { molqExecutionQueryOptions } from "./queries";

const useLayoutStyles = makeStyles({
  job: {
    display: "inline-flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
});

/** The files list's first item: the job, not a file. */
const JOB_ITEM = "job";

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const MolqRunView = ({ attempt, files }: RunViewProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const openFile = useOpenAttemptFile();
  const record = useQuery(molqExecutionQueryOptions(attempt));
  const [picked, setPicked] = useState(JOB_ITEM);
  const scheduler = useMemo(() => sortSchedulerFiles(files), [files]);
  const file = scheduler.find((item) => item.relPath === picked) ?? null;
  const text = useAttemptText(file?.relPath ?? null);

  const executor = executorText(record.data);
  const status = record.data?.status ?? attempt.status;
  const items: RunViewFileItem[] = [
    {
      id: JOB_ITEM,
      label: (
        <span className={layoutStyles.job}>
          <StatusBadge status={status} />
          <span>{jobLabel(executor)}</span>
        </span>
      ),
      selected: !file,
    },
    ...scheduler.map((item) => ({
      id: item.relPath,
      label: item.relPath,
      meta: formatBytes(item.size),
      icon: <DocumentTextRegular aria-hidden className={layoutStyles.icon} />,
      selected: item.relPath === file?.relPath,
    })),
  ];
  const filesPanel = <RunOutputFiles mode="pick" items={items} onSelect={setPicked} />;

  if (file) {
    const state: RunViewStateSpec | null = text.loading
      ? { kind: "loading" }
      : text.error
        ? {
            kind: "error",
            sentence: `Could not read ${file.relPath}.`,
            detail: text.error,
            onRetry: text.refetch,
          }
        : !text.data
          ? {
              kind: "empty",
              title: `${file.relPath} is empty`,
              detail: "The scheduler has not written any output to this file.",
              action: <Button onClick={text.refetch}>Reload file</Button>,
            }
          : null;
    return (
      <RunOutputView
        files={filesPanel}
        actions={
          <Button
            appearance="subtle"
            aria-label={`Open ${file.relPath}`}
            onClick={() => openFile(file.relPath)}
            icon={<OpenRegular aria-hidden className={layoutStyles.icon} />}
          />
        }
        state={state}
      >
        <MolqFileText text={text.data ?? ""} />
      </RunOutputView>
    );
  }

  const molq = isMolqExecutor(executor);
  const state: RunViewStateSpec | null = record.isPending
    ? { kind: "loading" }
    : record.error
      ? {
          kind: "error",
          sentence: "Could not read the attempt's record.",
          detail: message(record.error),
          onRetry: () => void record.refetch(),
        }
      : !molq
        ? {
            kind: "empty",
            title: "Not a Molq attempt",
            detail: `${attempt.executionId} ran on ${executor.backend ?? "an unknown backend"}, not through Molq.`,
          }
        : null;
  return (
    <RunOutputView
      files={filesPanel}
      header={molq ? <MolqVerdict status={status} executor={executor} /> : null}
      actions={molq ? <MolqDuration record={record.data} /> : null}
      state={state}
    >
      <MolqJob record={record.data} status={status} executor={executor} />
    </RunOutputView>
  );
};
