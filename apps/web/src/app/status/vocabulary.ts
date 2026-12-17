import { type BadgeProps, tokens } from "@fluentui/react-components";
/**
 * The one status vocabulary (DS v1.4 §3). Every place that draws, colours,
 * words, groups or filters a status reads this table; nothing else maps
 * status strings. Nine execution states, plus the few lifecycle words of
 * non-execution entities (draft, attention) and an honest "unknown".
 */

import {
  ArrowRepeatAll16Filled,
  ArrowSync16Filled,
  CheckmarkCircle16Filled,
  CircleHint16Filled,
  Clock16Filled,
  DismissCircle16Filled,
  Edit16Filled,
  ErrorCircle16Filled,
  type FluentIcon,
  QuestionCircle16Filled,
  Warning16Filled,
} from "@fluentui/react-icons";

export const EXECUTION_STATUSES = [
  "succeeded",
  "failed",
  "interrupted",
  "running",
  "finalizing",
  "queued",
  "pending",
  "cancelled",
  "cached",
] as const;

export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];
/** Execution states + lifecycle words of other entities + unknown. */
export type StatusKey = ExecutionStatus | "draft" | "attention" | "unavailable" | "unknown";

/** Chart / filter groups — the colours a chart or a legend may use. */
export type ChartGroupId =
  | "running"
  | "queued"
  | "succeeded"
  | "failed"
  | "interrupted"
  | "cancelled";

/** Semantic tone shared by badges, chart legends and workflow edges. */
export type StatusTone =
  | "completed"
  | "failed"
  | "warning"
  | "running"
  | "queued"
  | "ready"
  | "cancelled"
  | "cached"
  | "draft";

export interface StatusSpec {
  key: StatusKey;
  word: string;
  glyph: FluentIcon;
  tone: StatusTone;
  group: ChartGroupId | null;
  badgeColor: NonNullable<BadgeProps["color"]>;
}

const badgeColors = {
  completed: "success",
  failed: "danger",
  warning: "warning",
  running: "brand",
  queued: "informative",
  ready: "informative",
  cached: "informative",
  cancelled: "informative",
  draft: "informative",
} satisfies Record<StatusTone, BadgeProps["color"]>;

const spec = (
  key: StatusKey,
  word: string,
  glyph: FluentIcon,
  tone: StatusTone,
  group: ChartGroupId | null,
): StatusSpec => ({ key, word, glyph, tone, group, badgeColor: badgeColors[tone] });

export const STATUS: Record<StatusKey, StatusSpec> = {
  succeeded: spec("succeeded", "Succeeded", CheckmarkCircle16Filled, "completed", "succeeded"),
  failed: spec("failed", "Failed", ErrorCircle16Filled, "failed", "failed"),
  interrupted: spec("interrupted", "Interrupted", Warning16Filled, "warning", "interrupted"),
  running: spec("running", "Running", ArrowSync16Filled, "running", "running"),
  finalizing: spec("finalizing", "Finalizing", ArrowSync16Filled, "running", "running"),
  queued: spec("queued", "Queued", Clock16Filled, "queued", "queued"),
  pending: spec("pending", "Pending", CircleHint16Filled, "ready", "queued"),
  cancelled: spec("cancelled", "Cancelled", DismissCircle16Filled, "cancelled", "cancelled"),
  cached: spec("cached", "Cached", ArrowRepeatAll16Filled, "cached", null),
  draft: spec("draft", "Draft", Edit16Filled, "draft", null),
  attention: spec("attention", "Needs review", Warning16Filled, "warning", null),
  unavailable: spec("unavailable", "Unavailable", Warning16Filled, "warning", null),
  unknown: spec("unknown", "Unknown", QuestionCircle16Filled, "draft", null),
};

const toneColors: Record<StatusTone, string> = {
  completed: tokens.colorStatusSuccessForeground1,
  failed: tokens.colorStatusDangerForeground1,
  warning: tokens.colorStatusWarningForeground1,
  running: tokens.colorBrandForeground1,
  queued: tokens.colorNeutralForeground2,
  ready: tokens.colorNeutralForeground3,
  cancelled: tokens.colorNeutralForeground3,
  cached: tokens.colorBrandForeground2,
  draft: tokens.colorNeutralForeground3,
};
export const toneColor = (tone: StatusTone): string => toneColors[tone];

const ALIASES: Record<string, StatusKey> = {
  succeeded: "succeeded",
  success: "succeeded",
  completed: "succeeded",
  done: "succeeded",
  ok: "succeeded",
  passed: "succeeded",
  granted: "succeeded",
  approved: "succeeded",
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
  finalizing: "finalizing",
  queued: "queued",
  submitted: "queued",
  scheduled: "queued",
  created: "queued",
  pending: "pending",
  not_started: "pending",
  cancelled: "cancelled",
  canceled: "cancelled",
  user_cancelled: "cancelled",
  aborted: "cancelled",
  killed: "cancelled",
  stopped: "cancelled",
  skipped: "cancelled",
  superseded: "cancelled",
  archived: "cancelled",
  expired: "cancelled",
  cached: "cached",
  reused: "cached",
  draft: "draft",
  attention: "attention",
  // Each word reads back as its own status (a grouped list is keyed by the word).
  "needs review": "attention",
  unavailable: "unavailable",
  warning: "attention",
  awaiting_review: "attention",
  waiting_for_review: "attention",
  blocked: "attention",
  conflicting: "attention",
  paused: "attention",
  stale: "attention",
};

/** Any wire spelling → the vocabulary. An unknown word stays "unknown". */
export const normalizeStatus = (raw: string | null | undefined): StatusKey =>
  raw ? (ALIASES[raw.trim().toLowerCase()] ?? "unknown") : "unknown";

export const statusSpec = (raw: string | null | undefined): StatusSpec =>
  STATUS[normalizeStatus(raw)];

export const statusWord = (raw: string | null | undefined): string => statusSpec(raw).word;

export const chartGroupOf = (raw: string | null | undefined): ChartGroupId | null =>
  statusSpec(raw).group;

export interface ChartGroupSpec {
  id: ChartGroupId;
  label: string;
  tone: StatusTone;
  /** Fluent foreground used by the chart and its legend. */
  color: string;
  /** Waiting work is drawn as an outline, not a fill. */
  outline: boolean;
}

const group = (
  id: ChartGroupId,
  label: string,
  tone: StatusTone,
  outline = false,
): ChartGroupSpec => ({ id, label, tone, color: toneColor(tone), outline });

/** One order for every chart, legend and filter list. */
export const CHART_GROUPS: readonly ChartGroupSpec[] = [
  group("running", "Running", "running"),
  group("queued", "Queued", "queued", true),
  group("succeeded", "Succeeded", "completed"),
  group("failed", "Failed", "failed"),
  group("interrupted", "Interrupted", "warning"),
  group("cancelled", "Cancelled", "cancelled"),
];

export const chartGroup = (id: ChartGroupId): ChartGroupSpec =>
  CHART_GROUPS.find((item) => item.id === id) as ChartGroupSpec;

/** Outcomes a finished attempt can have — the basis of every success share. */
export const FINISHED_GROUPS: readonly ChartGroupId[] = [
  "succeeded",
  "failed",
  "interrupted",
  "cancelled",
];

/**
 * Work that needs a person: it stopped without the result. Cancelled is a
 * person's own decision and does not ask for one. The status bar counts these,
 * the Attention list shows them, and `/runs?status=failed,interrupted` opens them.
 */
export const ATTENTION_GROUPS: readonly ChartGroupId[] = ["failed", "interrupted"];

export const needsAttention = (raw: string | null | undefined): boolean => {
  const id = chartGroupOf(raw);
  return id !== null && ATTENTION_GROUPS.includes(id);
};

/** Work the server will still stop: queued, running, finalizing. */
export const isActiveStatus = (raw: string | null | undefined): boolean => {
  const key = normalizeStatus(raw);
  return key === "queued" || key === "running" || key === "finalizing";
};

/** A run reads as its latest attempt; no attempt yet is "not started". */
export const latestStatus = (attempts: readonly { status: string }[]): StatusKey =>
  attempts.length === 0 ? "pending" : normalizeStatus(attempts[attempts.length - 1]?.status);

/** Counts per chart group, plus the total (which includes uncounted states). */
export type StatusCounts = { total: number } & Record<ChartGroupId, number>;

export const emptyCounts = (): StatusCounts => ({
  total: 0,
  running: 0,
  queued: 0,
  succeeded: 0,
  failed: 0,
  interrupted: 0,
  cancelled: 0,
});

/** Roll statuses up into the chart groups; every status counts in the total. */
export const countStatuses = (statuses: Iterable<string | null | undefined>): StatusCounts => {
  const counts = emptyCounts();
  for (const status of statuses) {
    counts.total += 1;
    const id = chartGroupOf(status);
    if (id) counts[id] += 1;
  }
  return counts;
};
