import type { BadgeProps } from "@fluentui/react-components";
/**
 * The one status vocabulary (Foundations · Status: one glyph, one word, one
 * meaning). Every place that draws, colours, words, groups, counts or filters
 * a status reads this table; nothing else maps status strings.
 *
 * Seven run states in one canonical order, `No runs` for an empty container,
 * and `Problem`, which is not a run state at all: a permission denied, an
 * unreadable file, a status word molab cannot read.
 *
 * Wire words are plain strings so any server spelling (and new ones, such as
 * `stopped` or a server `displayStatus`) reads without a client change.
 */

import {
  CheckmarkCircle16Filled,
  CircleHint16Regular,
  Clock16Regular,
  DismissCircle16Filled,
  ErrorCircle16Filled,
  type FluentIcon,
  RecordStop16Regular,
  Warning16Filled,
  Warning16Regular,
} from "@fluentui/react-icons";
import { STATUS_INK } from "@/lib/status-ink";
import { RunningRing16 } from "./glyphs";

/** The run states, in the one order of facets, legends, the status bar and lists. */
export const RUN_STATUSES = [
  "running",
  "queued",
  "interrupted",
  "failed",
  "stopped",
  "cancelled",
  "succeeded",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** The vocabulary in order: the run states, then `none` (No runs). */
export const STATUS_ORDER = [...RUN_STATUSES, "none"] as const;

/** A run state, `none` (nothing ran), or `problem` (not a run state). */
export type StatusKey = RunStatus | "none" | "problem";

/** Chart / filter groups are the run states. */
export type ChartGroupId = RunStatus;

/** A status's colour role; one per key. Kept as a name for workflow edges and charts. */
export type StatusTone = StatusKey;

export interface StatusSpec {
  key: StatusKey;
  /** The word: "Interrupted". */
  word: string;
  /** The tooltip, verbatim from Foundations: "molab lost contact (no heartbeat)…". */
  meaning: string;
  glyph: FluentIcon;
  tone: StatusTone;
  group: ChartGroupId | null;
  badgeColor: NonNullable<BadgeProps["color"]>;
}

const spec = (
  key: StatusKey,
  word: string,
  meaning: string,
  glyph: FluentIcon,
  group: ChartGroupId | null,
): StatusSpec => ({ key, word, meaning, glyph, tone: key, group, badgeColor: "informative" });

export const STATUS: Record<StatusKey, StatusSpec> = {
  running: spec("running", "Running", "Working now.", RunningRing16, "running"),
  queued: spec("queued", "Queued", "Waiting for the scheduler.", Clock16Regular, "queued"),
  interrupted: spec(
    "interrupted",
    "Interrupted",
    "molab lost contact (no heartbeat). The code may have been fine.",
    Warning16Filled,
    "interrupted",
  ),
  failed: spec(
    "failed",
    "Failed",
    "The job ended with an error or without an exit status.",
    ErrorCircle16Filled,
    "failed",
  ),
  stopped: spec(
    "stopped",
    "Stopped",
    "Reached its step limit before the stop rule was met: not converged.",
    RecordStop16Regular,
    "stopped",
  ),
  cancelled: spec(
    "cancelled",
    "Cancelled",
    "Stopped on purpose.",
    DismissCircle16Filled,
    "cancelled",
  ),
  succeeded: spec(
    "succeeded",
    "Succeeded",
    "Finished and met its goal.",
    CheckmarkCircle16Filled,
    "succeeded",
  ),
  none: spec("none", "No runs", "Nothing has run here yet.", CircleHint16Regular, null),
  problem: spec(
    "problem",
    "Problem",
    "Not a run state: permission denied or an unreadable file.",
    Warning16Regular,
    null,
  ),
};

export { STATUS_INK };

/** The closest Fluent token, used where molab's variables are not installed (other hosts). */
const TOKEN_FALLBACK: Record<StatusKey, string> = {
  running: "var(--colorBrandForeground1)",
  queued: "var(--colorNeutralForeground3)",
  interrupted: "var(--colorStatusWarningForeground1)",
  failed: "var(--colorStatusDangerForeground1)",
  stopped: "var(--colorNeutralForeground2)",
  cancelled: "var(--colorNeutralForeground4)",
  succeeded: "var(--colorStatusSuccessForeground1)",
  none: "var(--colorNeutralForeground4)",
  problem: "var(--colorNeutralForeground3)",
};

const cssVarName = (key: StatusKey): string =>
  `--molabStatus${key.charAt(0).toUpperCase()}${key.slice(1)}`;

/** The CSS colour of a status glyph: follows the theme through `statusCssVariables`. */
export const statusColor = (key: StatusKey): string =>
  `var(${cssVarName(key)}, ${TOKEN_FALLBACK[key]})`;

/** Compatibility name: a tone is a status key. */
export const toneColor = (tone: StatusTone): string => statusColor(tone);

/** `--molabStatus*` declarations for one theme, installed on the document body. */
export const statusCssVariables = (mode: "light" | "dark"): Record<string, string> =>
  Object.fromEntries(
    (Object.keys(STATUS_INK[mode]) as StatusKey[]).map((key) => [
      cssVarName(key),
      STATUS_INK[mode][key],
    ]),
  );

// ── Wire words → the vocabulary ──────────────────────────────────────────────

const ALIASES: Record<string, StatusKey> = {
  succeeded: "succeeded",
  success: "succeeded",
  completed: "succeeded",
  complete: "succeeded",
  done: "succeeded",
  ok: "succeeded",
  passed: "succeeded",
  granted: "succeeded",
  approved: "succeeded",
  cached: "succeeded",
  reused: "succeeded",
  failed: "failed",
  error: "failed",
  invalid: "failed",
  lost: "failed",
  rejected: "failed",
  timed_out: "failed",
  interrupted: "interrupted",
  running: "running",
  in_progress: "running",
  retrying: "running",
  finalizing: "running",
  queued: "queued",
  submitted: "queued",
  scheduled: "queued",
  created: "queued",
  pending: "none",
  not_started: "none",
  waiting: "queued",
  waiting_for_review: "queued",
  awaiting_review: "queued",
  paused: "queued",
  stopped: "stopped",
  not_converged: "stopped",
  step_limit: "stopped",
  cancelled: "cancelled",
  canceled: "cancelled",
  user_cancelled: "cancelled",
  aborted: "cancelled",
  killed: "cancelled",
  skipped: "cancelled",
  superseded: "cancelled",
  archived: "cancelled",
  expired: "cancelled",
  none: "none",
  "no runs": "none",
  draft: "none",
  problem: "problem",
  unavailable: "problem",
  unreadable: "problem",
  attention: "problem",
  "needs review": "problem",
  warning: "problem",
  blocked: "problem",
  conflicting: "problem",
  stale: "problem",
};

const wire = (raw: string | null | undefined): string => (raw ?? "").trim().toLowerCase();

/**
 * Any wire spelling → the vocabulary. Nothing (null, "") reads as `none`; a
 * word molab does not know reads as `problem`, never as a guessed state.
 */
export const normalizeStatus = (raw: string | null | undefined): StatusKey => {
  const word = wire(raw);
  if (!word) return "none";
  return ALIASES[word] ?? "problem";
};

export const statusSpec = (raw: string | null | undefined): StatusSpec =>
  STATUS[normalizeStatus(raw)];

export const statusWord = (raw: string | null | undefined): string => statusSpec(raw).word;

export const statusMeaning = (raw: string | null | undefined): string => statusSpec(raw).meaning;

export const chartGroupOf = (raw: string | null | undefined): ChartGroupId | null =>
  statusSpec(raw).group;

// ── Finer distinctions the vocabulary folds, as predicates ───────────────────

const ACTIVE_WORDS = new Set([
  "queued",
  "submitted",
  "scheduled",
  "created",
  "running",
  "in_progress",
  "retrying",
  "finalizing",
]);

/** Work the server will still stop: queued, running, finalizing. */
export const isActiveStatus = (raw: string | null | undefined): boolean =>
  ACTIVE_WORDS.has(wire(raw));

/** Nothing has started: no status yet, or a journal's `pending` / `not_started`. */
export const isNotStarted = (raw: string | null | undefined): boolean => {
  const word = wire(raw);
  return word === "" || word === "pending" || word === "not_started" || word === "draft";
};

/** A task whose result was reused from an earlier attempt (shown as Succeeded). */
export const isReused = (raw: string | null | undefined): boolean => {
  const word = wire(raw);
  return word === "cached" || word === "reused";
};

/** The attempt finished its tasks and is sealing results (shown as Running). */
export const isFinalizing = (raw: string | null | undefined): boolean => wire(raw) === "finalizing";

/** Queued or running in the vocabulary: in flight. */
export const isInFlight = (raw: string | null | undefined): boolean => {
  const key = normalizeStatus(raw);
  return key === "running" || key === "queued";
};

// ── Attempts and runs ────────────────────────────────────────────────────────

/** As much of an attempt as its displayed status needs. */
export interface StatusBearer {
  status?: string | null;
  /** The server's display status, when it sends one (it wins). */
  displayStatus?: string | null;
  /** The sealed error; `{ type: "ZombieRun" }` is a lost heartbeat. */
  error?: unknown;
}

const errorType = (error: unknown): string | null =>
  error && typeof error === "object" && typeof (error as { type?: unknown }).type === "string"
    ? (error as { type: string }).type
    : null;

/**
 * The status an attempt shows. A server `displayStatus` wins; else a failure
 * whose error is `ZombieRun` (molab reaped a lost owner) reads as Interrupted.
 */
export const attemptStatus = (attempt: StatusBearer | null | undefined): StatusKey => {
  if (!attempt) return "none";
  if (attempt.displayStatus) return normalizeStatus(attempt.displayStatus);
  const key = normalizeStatus(attempt.status);
  return key === "failed" && errorType(attempt.error) === "ZombieRun" ? "interrupted" : key;
};

/** A run reads as its latest attempt; no attempt yet is `none`. */
export const latestStatus = (attempts: readonly StatusBearer[]): StatusKey =>
  attempts.length === 0 ? "none" : attemptStatus(attempts[attempts.length - 1]);

// ── Groups, counts, attention ────────────────────────────────────────────────

export interface ChartGroupSpec {
  id: ChartGroupId;
  label: string;
  tone: StatusTone;
  /** CSS colour of the glyph and legend swatch (theme-following). */
  color: string;
  /** Waiting work is drawn as an outline, not a fill. */
  outline: boolean;
}

/** One order for every chart, legend and filter list. */
export const CHART_GROUPS: readonly ChartGroupSpec[] = RUN_STATUSES.map((id) => ({
  id,
  label: STATUS[id].word,
  tone: id,
  color: statusColor(id),
  outline: id === "queued",
}));

export const chartGroup = (id: ChartGroupId): ChartGroupSpec =>
  CHART_GROUPS.find((item) => item.id === id) as ChartGroupSpec;

/** Outcomes a finished attempt can have — the basis of every success share. */
export const FINISHED_GROUPS: readonly ChartGroupId[] = [
  "interrupted",
  "failed",
  "stopped",
  "cancelled",
  "succeeded",
];

/**
 * Work that may need a person: it ended without its result for a reason
 * molab cannot judge. Stopped (not converged) and Cancelled (a person's own
 * choice) never ask for one.
 */
export const ATTENTION_GROUPS: readonly ChartGroupId[] = ["interrupted", "failed"];

/** A run's attention mark: open until someone resolves it; missing reads as open. */
export type AttentionMark = "open" | "resolved" | null | undefined;

/**
 * Failed or interrupted, and not marked resolved — the open-attention set
 * that Needs attention, the tree badge and the status bar all count. A rerun
 * that superseded the run does not close it; only `resolved` does.
 */
export const needsAttention = (
  raw: string | null | undefined,
  attention?: string | null,
): boolean => {
  const id = chartGroupOf(raw);
  return id !== null && ATTENTION_GROUPS.includes(id) && attention !== "resolved";
};

/** A run's `attention` mark when it carries one (newer servers), else undefined (open). */
export const attentionMark = (item: unknown): string | null | undefined => {
  const mark =
    item && typeof item === "object" ? (item as { attention?: unknown }).attention : null;
  return typeof mark === "string" ? mark : undefined;
};

/** The same, for a run or attempt object: its displayed status and its `attention` mark. */
export const isOpenAttention = (item: StatusBearer & { attention?: string | null }): boolean =>
  needsAttention(attemptStatus(item), item.attention);

/** Counts per run state, plus the total (which includes `none` and `problem`). */
export type StatusCounts = { total: number } & Record<ChartGroupId, number>;

export const emptyCounts = (): StatusCounts => ({
  total: 0,
  running: 0,
  queued: 0,
  interrupted: 0,
  failed: 0,
  stopped: 0,
  cancelled: 0,
  succeeded: 0,
});

/** Roll statuses up into the run states; every status counts in the total. */
export const countStatuses = (statuses: Iterable<string | null | undefined>): StatusCounts => {
  const counts = emptyCounts();
  for (const status of statuses) {
    counts.total += 1;
    const id = chartGroupOf(status);
    if (id) counts[id] += 1;
  }
  return counts;
};

/** Open attention among runs: failed or interrupted, not resolved. */
export const countOpenAttention = (
  items: Iterable<StatusBearer & { attention?: string | null }>,
): number => {
  let count = 0;
  for (const item of items) if (isOpenAttention(item)) count += 1;
  return count;
};

/**
 * Severity for sorting and for a cell holding several runs: what most needs a
 * look first, then work in flight, then what is settled.
 */
export const SEVERITY_ORDER: readonly StatusKey[] = [
  "failed",
  "interrupted",
  "running",
  "queued",
  "stopped",
  "cancelled",
  "succeeded",
  "problem",
  "none",
];

/** A status's place in `SEVERITY_ORDER` (0 = most severe). */
export const statusRank = (raw: string | null | undefined): number =>
  SEVERITY_ORDER.indexOf(normalizeStatus(raw));

/** Finished with products to show: Succeeded, or Stopped (it ran, it did not converge). */
export const hasResult = (raw: string | null | undefined): boolean => {
  const key = normalizeStatus(raw);
  return key === "succeeded" || key === "stopped";
};

const TREE_ROLLUP: readonly StatusKey[] = ["failed", "interrupted", "running", "queued"];

/**
 * What a collapsed tree node shows of its runs: attention and live states
 * only, Failed > Interrupted > Running > Queued. Settled runs show nothing (null).
 */
/** The vocabulary keys of the runs that started (a run never started rolls up as nothing). */
const startedKeys = (statuses: Iterable<string | null | undefined>): Set<StatusKey> =>
  new Set(
    [...statuses]
      .filter((status) => !isNotStarted(status))
      .map((status) => normalizeStatus(status)),
  );

export const treeRollup = (statuses: Iterable<string | null | undefined>): StatusKey | null => {
  const keys = startedKeys(statuses);
  return TREE_ROLLUP.find((key) => keys.has(key)) ?? null;
};

const SUMMARY_ROLLUP: readonly StatusKey[] = [
  "failed",
  "interrupted",
  "running",
  "queued",
  "stopped",
  "succeeded",
  "cancelled",
];

/**
 * The one status a set of runs reads as in a summary: attention first, then
 * work in flight, then what is settled. No runs is `none`.
 */
export const rollupStatus = (statuses: Iterable<string | null | undefined>): StatusKey => {
  const keys = startedKeys(statuses);
  return SUMMARY_ROLLUP.find((key) => keys.has(key)) ?? "none";
};
