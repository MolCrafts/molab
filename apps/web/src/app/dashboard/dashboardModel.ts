/** Whether the workspace's run inventory can be read, and what to say when it cannot. Pure. */

import type { WorkspaceRunRow } from "@/app/runs/types";
import type { WorkspaceSnapshot } from "@/app/types";

const MAX_PROBLEMS = 5;

export interface WorkspaceProblem {
  id: string;
  title: string;
  detail: string;
  href?: string;
  actionLabel?: string;
  tone: "critical" | "warning";
}

export interface WorkspaceProblems {
  shown: WorkspaceProblem[];
  /** Problems past the ones shown. */
  hidden: number;
}

export interface InventoryOptions {
  runsError?: string | null;
  truncated?: boolean;
  /** Workspace keys whose run page failed this poll, even if the snapshot still looks reachable. */
  unreachableKeys?: readonly string[];
}

/** True when the overview must not claim the lab is quiet. Truncation alone is still usable data. */
export const isInventoryBlocked = (
  snapshot: WorkspaceSnapshot,
  options: InventoryOptions = {},
): boolean =>
  Boolean(options.runsError) ||
  (options.unreachableKeys?.length ?? 0) > 0 ||
  snapshot.workspaces.some((workspace) => workspace.unreachable || workspace.needsAuth);

/** Skeleton until the first successful poll, unless a known blocker should stay visible. */
export const showDashboardSkeleton = ({
  loading,
  rowCount,
  synced,
  blocked,
}: {
  loading: boolean;
  rowCount: number;
  synced: boolean;
  blocked: boolean;
}): boolean => rowCount === 0 && !blocked && (loading || !synced);

/** An execution exists, so the overview has something to measure. */
export const hasMeasurableExecutions = (rows: readonly WorkspaceRunRow[]): boolean =>
  rows.some((run) => run.statusSummary.total > 0 || run.executions.length > 0);

/**
 * The Workspace rail section is the dashboard. Keep it until the first successful
 * poll, and while the inventory is blocked. Hide it when that poll has nothing
 * to measure. `loading` is ignored after the first sync so a refresh does not
 * flash the section back.
 */
export const showWorkspaceTab = ({
  synced,
  blocked,
  measurable,
}: {
  synced: boolean;
  blocked: boolean;
  measurable: boolean;
}): boolean => {
  if (!synced || blocked) return true;
  return measurable;
};

/** A failed poll first, then workspaces that are down, then those that sent no runs. */
export const workspaceProblems = (
  snapshot: WorkspaceSnapshot,
  options: InventoryOptions = {},
): WorkspaceProblems => {
  // A verification-code wait is the connect dialog, not a failed workspace.
  const flagged = snapshot.workspaces.filter(
    (workspace) => workspace.unreachable || workspace.needsAuth,
  );
  const down = flagged.filter((workspace) => !workspace.needsAuth);
  const silent = (options.unreachableKeys ?? []).filter(
    (key) => !flagged.some((workspace) => workspace.key === key),
  );
  const labelOf = (key: string): string =>
    snapshot.workspaces.find((workspace) => workspace.key === key)?.label || key;
  const problems: WorkspaceProblem[] = [
    ...(options.runsError
      ? [
          {
            id: "runs-unavailable",
            title: "Runs are unavailable.",
            detail: options.runsError,
            tone: "critical" as const,
          },
        ]
      : []),
    ...down.map((workspace) => ({
      id: `workspace-${workspace.key}`,
      title: `${workspace.label} is unreachable.`,
      detail: "Check the connection in Settings.",
      tone: "critical" as const,
    })),
    ...silent.map((key) => ({
      id: `runs-unreachable-${key || "active"}`,
      title: `${labelOf(key) || "This workspace"} did not return runs.`,
      detail: "This workspace was left out of the run list.",
      tone: "critical" as const,
    })),
    ...(options.truncated && !options.runsError
      ? [
          {
            id: "runs-truncated",
            title: "Some runs are not counted.",
            detail: "The workspace has more runs than the server returns at once.",
            href: "/runs",
            actionLabel: "Open runs",
            tone: "warning" as const,
          },
        ]
      : []),
  ];
  return {
    shown: problems.slice(0, MAX_PROBLEMS),
    hidden: Math.max(0, problems.length - MAX_PROBLEMS),
  };
};
