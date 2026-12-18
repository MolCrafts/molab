/**
 * A run's attempts: the picker at the right of the run's tab bar ("e02 ·
 * latest") and the hairline list, newest first, one attempt per row — glyph,
 * id, status and origin, one sentence of what it did, when and where, Open log.
 * The Overview and the Attempts tab draw the same rows; Attempts adds the
 * attempt's times and mode, and a plugin's attempt action (a Molq job).
 */

import {
  Button,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { CheckmarkRegular } from "@fluentui/react-icons";
import { useQueries } from "@tanstack/react-query";
import type { JSX } from "react";
import {
  executionOutputsQueryOptions,
  metricsRefetchInterval,
  runKeys,
} from "@/app/state/entityQueries";
import { attemptStatus, statusWord } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDateTime, formatDuration } from "@/lib/format";
import { readExecutionMetrics } from "@/plugins/molplot/read-metrics";
import { STEP_INTERVAL } from "@/plugins/molplot/resolution";
import {
  attemptHost,
  attemptOrigin,
  attemptSentence,
  type MetricFacts,
  metricFacts,
  NO_FACTS,
} from "./runOps";
import { attemptSeconds, runResultExecution } from "./runStory";

const useStyles = makeStyles({
  pickerRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  pickerButton: {
    fontFamily: tokens.fontFamilyBase,
    minWidth: "108px",
    justifyContent: "space-between",
  },
  menu: { minWidth: "280px" },
  menuId: { fontFamily: tokens.fontFamilyMonospace, minWidth: "32px" },
  menuLabel: { flex: 1, minWidth: 0 },
  menuTag: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground3 },
  list: {
    margin: 0,
    padding: 0,
    listStyleType: "none",
    ...shorthands.borderTop(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  row: {
    display: "grid",
    gridTemplateColumns: "16px minmax(0, 1fr) auto auto",
    columnGap: tokens.spacingHorizontalM,
    alignItems: "start",
    paddingBlock: tokens.spacingVerticalS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  glyph: { paddingTop: "2px" },
  head: { display: "flex", alignItems: "baseline", gap: tokens.spacingHorizontalS, minWidth: 0 },
  id: {
    fontFamily: tokens.fontFamilyMonospace,
    fontWeight: tokens.fontWeightSemibold,
  },
  sentence: {
    margin: 0,
    maxWidth: "720px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  times: {
    margin: 0,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  when: {
    textAlign: "right",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  where: { color: tokens.colorNeutralForeground3 },
  actions: { display: "flex", gap: tokens.spacingHorizontalS },
});

/** "latest", "run result", both, or nothing. */
export const attemptWord = (
  history: readonly ExecutionRecordSummary[],
  executionId: string,
): string => {
  const latest = history.at(-1)?.executionId === executionId;
  const result = runResultExecution(history)?.execution.executionId === executionId;
  return [latest ? "latest" : "", result ? "run result" : ""].filter(Boolean).join(" · ");
};

/** The run's attempt, at the right of its tab bar: "Attempt [e02 · latest]". */
export const AttemptPicker = ({
  history,
  selected,
  onSelect,
}: {
  history: readonly ExecutionRecordSummary[];
  selected: string | null;
  onSelect: (executionId: string) => void;
}): JSX.Element | null => {
  const styles = useStyles();
  const current = history.find((item) => item.executionId === selected) ?? history.at(-1);
  if (!current) return null;
  const word = attemptWord(history, current.executionId);
  return (
    <span className={styles.pickerRow}>
      <span id="run-attempt-label">Attempt</span>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <MenuButton
            size="small"
            className={styles.pickerButton}
            aria-labelledby="run-attempt-label run-attempt-value"
          >
            <span id="run-attempt-value">
              {[current.executionId, word].filter(Boolean).join(" · ")}
            </span>
          </MenuButton>
        </MenuTrigger>
        <MenuPopover className={styles.menu}>
          <MenuList>
            {[...history].reverse().map((attempt) => {
              const tag = attemptWord(history, attempt.executionId);
              const on = attempt.executionId === current.executionId;
              return (
                <MenuItem
                  key={attempt.executionId}
                  icon={<StatusIcon of={attempt} />}
                  onClick={() => onSelect(attempt.executionId)}
                  secondaryContent={on ? <CheckmarkRegular aria-label="shown" /> : undefined}
                >
                  <span className={styles.head}>
                    <span className={styles.menuId}>{attempt.executionId}</span>
                    <span className={styles.menuLabel}>
                      {[statusWord(attemptStatus(attempt)), formatDateTime(attempt.startedAt)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {tag ? <span className={styles.menuTag}>{tag}</span> : null}
                  </span>
                </MenuItem>
              );
            })}
          </MenuList>
        </MenuPopover>
      </Menu>
    </span>
  );
};

/** Each attempt's metric facts and product count, read once per attempt (shared keys). */
export const useAttemptFacts = (
  run: Pick<RunSummary, "projectId" | "experimentId" | "id">,
  attempts: readonly ExecutionRecordSummary[],
): Map<string, { facts: MetricFacts; products: number }> => {
  const metrics = useQueries({
    queries: attempts.map((attempt) => ({
      queryKey: runKeys.metrics(run.projectId, run.experimentId, run.id, attempt.executionId),
      queryFn: () =>
        readExecutionMetrics(
          {
            projectId: run.projectId,
            experimentId: run.experimentId,
            runId: run.id,
            executionId: attempt.executionId,
          },
          { stepInterval: STEP_INTERVAL },
        ),
      refetchInterval: metricsRefetchInterval(attempt.status),
      refetchIntervalInBackground: false,
    })),
  });
  const outputs = useQueries({
    queries: attempts.map((attempt) =>
      executionOutputsQueryOptions(run.projectId, run.experimentId, run.id, attempt.executionId),
    ),
  });
  return new Map(
    attempts.map((attempt, index) => {
      const read = metrics[index]?.data;
      return [
        attempt.executionId,
        {
          facts: read ? metricFacts(read.records) : NO_FACTS,
          products: outputs[index]?.data?.assets?.length ?? 0,
        },
      ];
    }),
  );
};

export interface AttemptAction {
  label: string;
  onClick: () => void;
}

export const AttemptRows = ({
  run,
  attempts,
  facts,
  detailed = false,
  now = Date.now(),
  onOpenLog,
  actionsOf,
}: {
  run: Pick<RunSummary, "projectId" | "experimentId" | "id">;
  /** Newest first. */
  attempts: readonly ExecutionRecordSummary[];
  facts: Map<string, { facts: MetricFacts; products: number }>;
  /** The Attempts tab: the attempt's start, end and mode as a third line. */
  detailed?: boolean;
  now?: number;
  onOpenLog: (executionId: string) => void;
  /** More actions an attempt offers (a plugin's: Scheduler job). */
  actionsOf?: (attempt: ExecutionRecordSummary) => readonly AttemptAction[];
}): JSX.Element => {
  const styles = useStyles();
  void run;
  return (
    <ul className={styles.list} aria-label="Attempts">
      {attempts.map((attempt) => {
        const key = attemptStatus(attempt);
        const read = facts.get(attempt.executionId) ?? { facts: NO_FACTS, products: 0 };
        const host = attemptHost(attempt);
        const when = [
          formatDateTime(attempt.startedAt ?? attempt.createdAt),
          // A queued attempt has not run: it has no duration yet.
          key === "queued" ? "" : formatDuration(attemptSeconds(attempt, now)),
        ]
          .filter(Boolean)
          .join(" · ");
        const extra = actionsOf?.(attempt) ?? [];
        return (
          <li key={attempt.executionId} className={styles.row}>
            <span className={styles.glyph}>
              <StatusIcon of={attempt} />
            </span>
            <div>
              <div className={styles.head}>
                <span className={styles.id}>{attempt.executionId}</span>
                <span>
                  {statusWord(key)} · {attemptOrigin(attempt)}
                </span>
              </div>
              <p className={styles.sentence}>
                {attemptSentence(attempt, read.facts, read.products)}
              </p>
              {detailed ? (
                <p className={styles.times}>
                  {[
                    attempt.startedAt ? `Started ${formatDateTime(attempt.startedAt)}` : "",
                    attempt.finishedAt ? `ended ${formatDateTime(attempt.finishedAt)}` : "",
                    `mode ${attempt.mode}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
            </div>
            <div className={styles.when}>
              <div>{when}</div>
              {host ? <div className={styles.where}>{host}</div> : null}
            </div>
            <div className={styles.actions}>
              {extra.map((action) => (
                <Button size="small" key={action.label} onClick={action.onClick}>
                  {action.label}
                </Button>
              ))}
              <Button
                size="small"
                aria-label={`Open log of ${attempt.executionId}`}
                onClick={() => onOpenLog(attempt.executionId)}
              >
                Open log
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
