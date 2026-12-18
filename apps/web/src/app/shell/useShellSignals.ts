/**
 * What the status bar reports about the workspace (L00): how many runs need
 * attention, and when the workspace was last read. Shares the Runs table's
 * query (one cache entry); the status bar only asks every 30 s, and the Runs
 * page's faster poll serves it while that page is open.
 */

import { useQuery } from "@tanstack/react-query";
import { runPresentationStatus } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { workspaceRunsQueryOptions } from "@/app/runs/useWorkspaceRuns";
import {
  ATTENTION_GROUPS,
  attentionMark,
  type ChartGroupId,
  needsAttention,
} from "@/app/status/vocabulary";

const STATUS_BAR_POLL_MS = 30_000;

/** Run states the failures indicator counts and the filtered Runs table shows. */
export const ATTENTION_STATUSES = ATTENTION_GROUPS;

/**
 * Runs, not attempts, in the open-attention set: failed or interrupted and
 * not marked resolved. Needs attention and the tree badge count the same set.
 */
export const attentionCount = (runs: readonly WorkspaceRunRow[] | undefined): number =>
  runs
    ? runs.filter((run) => needsAttention(runPresentationStatus(run), attentionMark(run))).length
    : 0;

/** The open set by state, in canonical order: what the status bar prints ("2 interrupted"). */
export const attentionBreakdown = (
  runs: readonly WorkspaceRunRow[] | undefined,
): { status: ChartGroupId; count: number }[] =>
  ATTENTION_STATUSES.map((status) => ({
    status,
    count: (runs ?? []).filter(
      (run) => runPresentationStatus(run) === status && needsAttention(status, attentionMark(run)),
    ).length,
  })).filter((item) => item.count > 0);

export interface ShellSignals {
  runsUnavailable: boolean;
  attention: number;
  lastSyncedAt: Date | null;
}

export const useShellSignals = (): ShellSignals => {
  const query = useQuery({ ...workspaceRunsQueryOptions(), refetchInterval: STATUS_BAR_POLL_MS });
  return {
    runsUnavailable: query.isError,
    attention: attentionCount(query.data?.runs),
    lastSyncedAt: query.dataUpdatedAt > 0 ? new Date(query.dataUpdatedAt) : null,
  };
};
