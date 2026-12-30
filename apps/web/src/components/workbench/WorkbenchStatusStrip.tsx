import {
  Badge,
  Button,
  Link,
  makeStyles,
  mergeClasses,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  ProgressBar,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DismissRegular, LaptopRegular, ServerRegular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { type JSX, type ReactNode, useEffect, useRef, useState } from "react";
import { getWorkspaceQueryScope } from "@/app/state/workspaceSwitchEvents";
import { statusWord } from "@/app/status/vocabulary";
import type { ServedWorkspaceSummary } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { ProblemIcon, StatusIcon } from "@/components/workbench/StatusBadge";
import { useStatusMessage } from "@/hooks/useStatusMessage";
import { formatClock, formatRelative } from "@/lib/format";
import { reportStatus } from "@/lib/status-report";
import { ui } from "@/lib/ui-tokens";

import { parseHostQualifiedLabel } from "@/lib/workspace-path";

export interface WorkbenchStatusStripProps {
  className?: string;
  isRefreshing?: boolean;
  /**
   * Called once when a remote index walk finishes (phase → done) so the
   * shell can re-fetch projects after a background link/refresh.
   */
  onRemoteIndexReady?: () => void;
  /** Active served workspace for the connection-status popover. */
  activeWorkspace?: ServedWorkspaceSummary | null;
  /**
   * Reconnect / re-auth (remote OTP) or hard refresh. Icon-only control in
   * the connection popover — no label text.
   */
  onReconnect?: () => void;
  /** Right-aligned plugin status-bar items. */
  extras?: ReactNode;
  /**
   * Run counts at the right, in canonical order: running and queued when
   * present, then the open-attention set ("2 interrupted", "1 failed"), the
   * same set Needs attention and the tree badge count. Nothing when clear;
   * a click opens the workspace Runs filtered to that state.
   */
  counts?: readonly { status: string; count: number }[];
  onOpenStatus?: (status: string) => void;
  /** When the workspace was last read; shown while nothing else is reporting. */
  lastSyncedAt?: Date | null;
  loadFailed?: boolean;
}

const LOADING_TIP = "Loading workspace…";

interface CacheStatus {
  cached: boolean;
  ready?: boolean | null;
  indexing?: boolean | null;
  phase: string;
  total: number;
  done: number;
  percent: number | null;
  message: string;
}

const useStyles = makeStyles({
  strip: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    display: "flex",
    alignItems: "center",
    // One line at every width and text size: the activity text gives way first.
    flexWrap: "nowrap",
    overflowX: "auto",
    // Never squeezed by a tall page: the page scrolls, the bar keeps its line.
    flexShrink: 0,
    paddingInline: tokens.spacingHorizontalS,
    gap: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorNeutralBackground2,
    borderTop: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
  },
  connection: { flexShrink: 0, whiteSpace: "nowrap" },
  countLabel: { [ui.media.narrow]: { display: "none" } },
  count: {
    minWidth: "auto",
    flexShrink: 0,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  activity: {
    display: "flex",
    alignItems: "center",
    flex: "1 1 auto",
    whiteSpace: "nowrap",
    minWidth: 0,
    gap: tokens.spacingHorizontalS,
  },
  text: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  progress: { minWidth: ui.column.count, flexGrow: 1, maxWidth: ui.column.description },
  surface: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    maxWidth: ui.measure.form,
    overflowWrap: "anywhere",
  },
});
function isRemoteIndexing(body: CacheStatus | null): boolean {
  if (!body?.cached) return false;
  return body.phase === "fetching" || body.indexing === true;
}

function connectionHeadline(args: {
  busy: boolean;
  unreachable: boolean;
  needsAuth: boolean;
  hasWorkspace: boolean;
}): {
  label: string;
  color: "subtle" | "danger" | "informative" | "success";
} {
  if (args.needsAuth) {
    return { label: "Verification code", color: "subtle" };
  }
  if (args.unreachable) {
    return { label: "Not connected", color: "danger" };
  }
  if (args.busy) {
    return { label: "Syncing", color: "informative" };
  }
  if (!args.hasWorkspace) {
    return { label: "No workspace", color: "subtle" };
  }
  return { label: "Connected", color: "success" };
}

export const WorkbenchStatusStrip = ({
  className,
  isRefreshing = false,
  onRemoteIndexReady,
  activeWorkspace = null,
  onReconnect,
  extras,
  counts = [],
  onOpenStatus,
  lastSyncedAt = null,
  loadFailed = false,
}: WorkbenchStatusStripProps): JSX.Element => {
  const styles = useStyles();
  const { activity, dismissActivity } = useStatusMessage();
  const cacheQuery = useQuery({
    queryKey: ["remote-cache-status", getWorkspaceQueryScope(), activeWorkspace?.key],
    enabled: Boolean(activeWorkspace?.isRemote && !activeWorkspace.unreachable),
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/workspace/cache/status", { signal });
      if (!response.ok) throw new Error(`Remote index unavailable (${response.status})`);
      return (await response.json()) as CacheStatus;
    },
    refetchInterval: (query) =>
      query.state.status !== "error" && isRemoteIndexing(query.state.data ?? null) ? 200 : 2000,
    refetchIntervalInBackground: false,
  });
  const cacheStatus =
    !cacheQuery.isError && !activeWorkspace?.unreachable && cacheQuery.data?.cached
      ? cacheQuery.data
      : null;
  const [statusOpen, setStatusOpen] = useState(false);
  const wasIndexing = useRef(false);
  const lastReportedPhase = useRef<string>("");

  // Only reporting is an effect; Query owns fetching, cancellation and visibility.
  useEffect(() => {
    const body = cacheStatus;
    const active = isRemoteIndexing(body) && !cacheQuery.isError && !activeWorkspace?.unreachable;
    if (active && body) {
      const percent = body.percent ?? (body.total > 0 ? (100 * body.done) / body.total : 0);
      const signature = `${body.phase}:${body.done}:${body.total}:${percent}`;
      if (signature !== lastReportedPhase.current) {
        lastReportedPhase.current = signature;
        reportStatus(body.message || "Syncing remote tree…", "info", percent);
      }
    } else if (wasIndexing.current) {
      lastReportedPhase.current = "";
      if (body?.phase === "done" && !cacheQuery.isError) {
        reportStatus("Remote index ready", "success");
        onRemoteIndexReady?.();
      } else if (body?.phase === "error") {
        toast.error(
          "Remote indexing stopped.",
          body.message || "The remote file index could not be completed.",
        );
      }
    }
    wasIndexing.current = active;
  }, [cacheStatus, cacheQuery.isError, activeWorkspace?.unreachable, onRemoteIndexReady]);

  // Generic workspace bootstrap / manual refresh — keep the strip busy for the
  // full fetch. progress=0 is sticky in the status bus; the strip maps 0 →
  // indeterminate so the bar shimmers instead of freezing as a zero-width fill.
  const wasRefreshing = useRef(false);
  // The tip on the line now, so the end of a load clears only its own tip.
  const activityText = useRef(activity.text);
  activityText.current = activity.text;
  useEffect(() => {
    if (isRemoteIndexing(cacheStatus)) {
      // Remote index owns the line — keep refresh edge tracking in sync so we
      // don't fire a stale "ready" tip when the local fetch ends mid-index.
      wasRefreshing.current = isRefreshing;
      return;
    }
    if (isRefreshing) {
      if (!wasRefreshing.current) {
        // progress=0 keeps the tip sticky (no 5s auto-clear); strip treats 0
        // as indeterminate so the bar shimmers instead of freezing at 0%.
        reportStatus(LOADING_TIP, "info", 0);
      }
      wasRefreshing.current = true;
      return;
    }
    if (wasRefreshing.current) {
      wasRefreshing.current = false;
      // A finished load says nothing (retrofit R4: no “Workspace ready”); clear
      // only the bootstrap tip — a warning that landed mid-refresh stays.
      if (activityText.current === LOADING_TIP) dismissActivity();
    }
  }, [isRefreshing, cacheStatus, dismissActivity]);

  const remoteBusy = isRemoteIndexing(cacheStatus);
  const remotePercent: number | undefined = (() => {
    if (!remoteBusy || !cacheStatus) return undefined;
    if (cacheStatus.percent != null && Number.isFinite(cacheStatus.percent)) {
      return cacheStatus.percent;
    }
    if (cacheStatus.total > 0) {
      return (100 * cacheStatus.done) / cacheStatus.total;
    }
    return undefined;
  })();

  const hasBusActivity = activity.text.length > 0;
  const showRemote = remoteBusy;
  const showSyncing = isRefreshing && !remoteBusy;
  const loading = showRemote || showSyncing;

  // Prefer live bus text (includes reportStatus progress suffix); fall back
  // to remote message / generic syncing.
  const lineText = hasBusActivity
    ? activity.text
    : showRemote
      ? cacheStatus?.message ||
        (cacheStatus && cacheStatus.total > 0
          ? `Syncing remote tree (${cacheStatus.done}/${cacheStatus.total})…`
          : "Syncing remote tree…")
      : showSyncing
        ? "Loading workspace…"
        : "";

  // Determinate only when we know a real percent; a generic load is
  // indeterminate. Treat progress 0 as "started, unknown fraction" so the bar
  // never freezes as a zero-width determinate fill.
  const rawProgress: number | undefined = hasBusActivity ? activity.progress : remotePercent;
  const lineProgress: number | undefined =
    rawProgress !== undefined && rawProgress > 0 ? rawProgress : undefined;

  const showProgressTrack = loading || lineProgress !== undefined;
  const indeterminate = loading && (lineProgress === undefined || (showSyncing && !remoteBusy));

  const isAlert = hasBusActivity && activity.type === "warning";
  const busy = Boolean(isRefreshing || remoteBusy);
  const unreachable = loadFailed || Boolean(activeWorkspace?.unreachable);
  const needsAuth = Boolean(activeWorkspace?.needsAuth);
  const connection = connectionHeadline({
    busy,
    unreachable,
    needsAuth,
    hasWorkspace: Boolean(activeWorkspace),
  });
  const WorkspaceIcon = activeWorkspace?.isRemote ? ServerRegular : LaptopRegular;
  const disconnected = unreachable && !needsAuth;

  const host = activeWorkspace ? parseHostQualifiedLabel(activeWorkspace.label)?.host : null;
  const connectionLabel = unreachable
    ? "Offline"
    : activeWorkspace?.isRemote
      ? `SSH: ${host ?? "Remote"}`
      : activeWorkspace
        ? "Local"
        : "Open folder";

  const reconnectLabel = needsAuth
    ? "Enter verification code"
    : unreachable
      ? "Reconnect"
      : "Reload";
  return (
    <footer data-shell-region="statusbar" className={mergeClasses(styles.strip, className)}>
      <Popover
        open={statusOpen}
        onOpenChange={(_, data) => setStatusOpen(data.open)}
        positioning="above-start"
      >
        <PopoverTrigger disableButtonEnhancement>
          <Button
            size="small"
            appearance="subtle"
            icon={
              disconnected ? (
                <ProblemIcon detail="The server does not answer." />
              ) : (
                <WorkspaceIcon />
              )
            }
            className={styles.connection}
            aria-label={`${connectionLabel} — ${connection.label}. Connection status`}
          >
            {connectionLabel}
          </Button>
        </PopoverTrigger>
        <PopoverSurface aria-label="Connection status" className={styles.surface}>
          <strong>{connectionLabel}</strong>
          <Badge color={connection.color}>{connection.label}</Badge>
          {activeWorkspace && (
            <code>
              {parseHostQualifiedLabel(activeWorkspace.label)?.root ?? activeWorkspace.label}
            </code>
          )}
          {onReconnect && (
            <Button
              onClick={() => {
                setStatusOpen(false);
                onReconnect();
              }}
            >
              {reconnectLabel}
            </Button>
          )}
        </PopoverSurface>
      </Popover>
      <div role="status" aria-live="polite" className={styles.activity}>
        {lineText ? (
          <>
            <span key={activity.pulse} title={lineText} className={styles.text}>
              {lineText}
            </span>
            {isAlert && (
              <Tooltip content="Dismiss status" relationship="label">
                <Button
                  size="small"
                  appearance="subtle"
                  aria-label="Dismiss status"
                  icon={<DismissRegular />}
                  onClick={dismissActivity}
                />
              </Tooltip>
            )}
          </>
        ) : disconnected ? (
          // States board, "Status bar · offline": the last good data stays and says how old it is.
          <>
            <span className={styles.text}>
              {lastSyncedAt
                ? `Showing data from ${formatClock(lastSyncedAt)}. Retrying`
                : "Retrying"}
            </span>
            {onReconnect && (
              <Link as="button" onClick={onReconnect}>
                Retry now
              </Link>
            )}
          </>
        ) : (
          lastSyncedAt && (
            <span className={styles.text} title={lastSyncedAt.toLocaleTimeString()}>
              Synced {formatRelative(lastSyncedAt)}
            </span>
          )
        )}
        {showProgressTrack && (
          <ProgressBar
            className={styles.progress}
            aria-label="Workspace progress"
            max={100}
            value={
              indeterminate || lineProgress === undefined
                ? undefined
                : Math.min(100, Math.max(0, lineProgress))
            }
          />
        )}
        {remoteBusy && cacheStatus && cacheStatus.total > 0 ? (
          <span>
            {cacheStatus.done}/{cacheStatus.total}
          </span>
        ) : (
          lineProgress !== undefined && !indeterminate && <span>{Math.round(lineProgress)}%</span>
        )}
      </div>
      {counts
        .filter((item) => item.count > 0)
        .map(({ status, count }) => {
          const text = `${count} ${statusWord(status).toLowerCase()}`;
          return (
            <Button
              key={status}
              size="small"
              appearance="subtle"
              className={styles.count}
              icon={<StatusIcon status={status} />}
              aria-label={`${text}: show in Runs`}
              onClick={() => onOpenStatus?.(status)}
            >
              <span>
                {count}
                <span className={styles.countLabel}> {statusWord(status).toLowerCase()}</span>
              </span>
            </Button>
          );
        })}
      {extras}
    </footer>
  );
};
