/** Run Attempts: every attempt in one table, newest first, and the picked one under it. */

import {
  Body1,
  Button,
  Link,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { useQueries } from "@tanstack/react-query";
import { type JSX, useState } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { Muted, View } from "@/app/components/entity/view";
import {
  executionJournalQueryOptions,
  journalRefetchInterval,
  runFilesQueryOptions,
} from "@/app/state/entityQueries";
import { attemptStatus, statusWord } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { flattenFileNodes } from "@/lib/file-type-discovery";
import { formatDateTime, formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { normalizeTaskGraph } from "@/plugins/workflow/flowgram-document";
import { AttemptPane } from "./AttemptPane";
import { attemptTasks } from "./attemptsModel";
import { attemptSeconds } from "./runStory";
import { useNow } from "./useAttemptJournals";

const useStyles = makeStyles({
  table: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: ui.measure.small,
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalL,
  },
  detail: {
    display: "grid",
    gridTemplateRows: "minmax(0, 1fr)",
    flexBasis: 0,
    flexGrow: 3,
    minHeight: 0,
  },
  row: { cursor: "pointer" },
  right: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  rightHead: { "& > *": { justifyContent: "flex-end" } },
  status: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    whiteSpace: "nowrap",
  },
  statusHead: { width: ui.column.description },
  open: { whiteSpace: "nowrap" },
  empty: { padding: tokens.spacingHorizontalXXL },
});

const HEADERS = [
  { label: "Attempt" },
  { label: "Status" },
  { label: "Started from" },
  { label: "Tasks reused", right: true },
  { label: "Tasks run", right: true },
  { label: "Files", right: true },
  { label: "Started", right: true },
  { label: "Duration", right: true },
];

export interface RunAttemptsProps {
  run: RunSummary;
  /** The attempt the page shows: picked first. */
  attempt: ExecutionRecordSummary | null;
  onStart: () => void;
  onOpenTab: (tab: string, at: { attemptId: string }) => void;
  onOpenLog: (executionId: string) => void;
}

/** Each attempt's task counts and file count; null until read. */
const useAttemptCounts = (run: RunSummary, attempts: readonly ExecutionRecordSummary[]) => {
  const journals = useQueries({
    queries: attempts.map((item) => ({
      ...executionJournalQueryOptions(run.projectId, run.experimentId, run.id, item.executionId),
      refetchInterval: journalRefetchInterval(item.status),
    })),
  });
  const listings = useQueries({
    queries: attempts.map((item) =>
      runFilesQueryOptions(run.projectId, run.experimentId, run.id, item.executionId),
    ),
  });
  return attempts.map((_, index) => {
    const journal = journals[index]?.data;
    const nodes = listings[index]?.data?.nodes;
    return {
      tasks: attemptTasks(journal ? normalizeTaskGraph(journal) : undefined),
      files: nodes ? flattenFileNodes(nodes).length : null,
    };
  });
};

export const RunAttempts = ({
  run,
  attempt,
  onStart,
  onOpenTab,
  onOpenLog,
}: RunAttemptsProps): JSX.Element => {
  const styles = useStyles();
  const newestFirst = [...run.executionHistory].reverse();
  const counts = useAttemptCounts(run, newestFirst);
  const now = useNow(newestFirst.some((item) => journalRefetchInterval(item.status) !== false));
  const [picked, setPicked] = useState<string | null>(attempt?.executionId ?? null);
  const shown = newestFirst.find((item) => item.executionId === picked);

  if (newestFirst.length === 0)
    return (
      <EmptyState
        className={styles.empty}
        title="No attempts yet"
        action={
          <Button size="small" appearance="primary" onClick={onStart}>
            Start run
          </Button>
        }
      />
    );
  return (
    <View>
      <div className={styles.table}>
        <Table size="small" aria-label="Attempts">
          <TableHeader>
            <TableRow>
              {HEADERS.map(({ label, right }) => (
                <TableHeaderCell
                  key={label}
                  className={
                    right ? styles.rightHead : label === "Status" ? styles.statusHead : undefined
                  }
                >
                  <Muted>{label}</Muted>
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {newestFirst.map((item, index) => {
              const { tasks, files } = counts[index] ?? { tasks: null, files: null };
              const key = attemptStatus(item);
              const base = item.basedOnExecutionId;
              const on = item.executionId === shown?.executionId;
              return (
                <TableRow
                  key={item.executionId}
                  className={styles.row}
                  appearance={on ? "brand" : "none"}
                  aria-selected={on}
                  onClick={() => setPicked(item.executionId)}
                >
                  <TableCell>
                    <Link as="button" appearance="subtle">
                      {item.executionId}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <span className={styles.status}>
                      <StatusIcon status={key} />
                      <Body1>{statusWord(key)}</Body1>
                      {tasks?.open && <Muted className={styles.open}>in {tasks.open}</Muted>}
                    </span>
                  </TableCell>
                  <TableCell>
                    {base ? (
                      <Link
                        as="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setPicked(base);
                        }}
                      >
                        {base}
                      </Link>
                    ) : (
                      <Muted>the beginning</Muted>
                    )}
                  </TableCell>
                  {[
                    tasks?.reused,
                    tasks?.ran,
                    files,
                    formatDateTime(item.startedAt),
                    item.startedAt ? formatDuration(attemptSeconds(item, now)) : "",
                  ].map((value, column) => (
                    <TableCell key={HEADERS[column + 3]?.label} className={styles.right}>
                      {value ?? ""}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {shown && (
        <div className={styles.detail}>
          <AttemptPane
            key={shown.executionId}
            run={run}
            attempt={shown}
            now={now}
            onOpenTab={(tab) => onOpenTab(tab, { attemptId: shown.executionId })}
            onOpenLog={() => onOpenLog(shown.executionId)}
            onClose={() => setPicked(null)}
          />
        </div>
      )}
    </View>
  );
};
