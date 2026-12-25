/**
 * Run lifecycle — status to allowed verbs, and the four creation modes.
 *
 * `executionModeOptions` mirrors the server rule:
 *   initial    — only when the run has no attempt
 *   rerun      — any terminal predecessor, including skipped and succeeded
 *   resume     — a failed, cancelled, interrupted or stopped predecessor
 *   reproduce  — a succeeded predecessor; the request always bypasses the cache
 * An active predecessor (queued, running, finalizing) enables nothing.
 * A still-active attempt anywhere else in the history does the same, even when
 * the selected predecessor has already succeeded. Pass that attempt's id as
 * `blockingExecutionId`.
 *
 * Harvest is not a creation mode. It is available on every terminal status.
 */

import {
  FINISHED_GROUPS,
  isActiveStatus,
  isNotStarted,
  normalizeStatus,
  type StatusKey,
} from "@/app/status/vocabulary";

const keyIn =
  (keys: readonly StatusKey[]) =>
  (status: string | null | undefined): boolean =>
    status !== null && status !== undefined && keys.includes(normalizeStatus(status));

/** Terminal outcomes that may be interpreted into Knowledge. */
export const isHarvestable = keyIn(FINISHED_GROUPS);

/** Every finished outcome; a skipped journal word reads Cancelled. */
export const isTerminal = keyIn(FINISHED_GROUPS);

/** Outcomes an attempt can resume from; Stopped continues training. */
const RESUMABLE: readonly StatusKey[] = ["failed", "cancelled", "interrupted", "stopped"];
export const isResumable = keyIn(RESUMABLE);

export type ExecutionModeValue = "initial" | "rerun" | "resume" | "reproduce";

export interface ExecutionModeOption {
  value: ExecutionModeValue;
  label: string;
  description: string;
  enabled: boolean;
  reason: string | null;
}

export type RunLifecyclePhase = "pending" | "running" | "retryable" | "succeeded" | "other";

/** A run's phase decides its one row verb: Start · Cancel · Resume. */
export function runPhase(status: string | null | undefined): RunLifecyclePhase {
  if (isNotStarted(status)) return "pending";
  if (isActiveStatus(status)) return "running";
  if (isResumable(status)) return "retryable";
  if (normalizeStatus(status) === "succeeded") return "succeeded";
  return "other";
}

export function canStart(status: string | null | undefined): boolean {
  return isNotStarted(status);
}

/** Queued, running, and finalizing — the same set the server will stop. */
export function canCancel(status: string): boolean {
  return isActiveStatus(status);
}

export function canResume(status: string): boolean {
  return isResumable(status);
}

export function canRerun(status: string): boolean {
  return isTerminal(status);
}

export function canReproduce(status: string): boolean {
  return normalizeStatus(status) === "succeeded";
}

export function executionModeOptions(input: {
  attempts: number;
  basedOnStatus: string | null;
  /** Set when some other attempt is still active. The selected one may already be terminal. */
  blockingExecutionId?: string | null;
}): ExecutionModeOption[] {
  const status = input.basedOnStatus?.toLowerCase() ?? null;
  const hasAttempt = input.attempts > 0;
  const blockingId = input.blockingExecutionId?.trim() || null;
  const active = (status !== null && isActiveStatus(status)) || blockingId !== null;
  const initialReason = hasAttempt ? "This run already has an attempt." : null;
  const missing = "This run has no attempt yet; start with Initial.";
  const activeReason = blockingId
    ? `${blockingId} is still running. Stop it before starting another attempt.`
    : "The predecessor execution is still active; cancel it first.";

  const reasonFor = (enabled: boolean, succeededReason: string | null): string | null => {
    if (!hasAttempt) return missing;
    if (active) return activeReason;
    if (enabled) return null;
    return succeededReason;
  };

  return [
    {
      value: "initial",
      label: "Initial",
      description: "Create an independent first realization.",
      enabled: !hasAttempt,
      reason: initialReason,
    },
    {
      value: "rerun",
      label: "Rerun",
      description: "Run the same scientific definition again.",
      enabled: hasAttempt && !active && (status === null || canRerun(status)),
      reason: reasonFor(hasAttempt && !active && (status === null || canRerun(status)), null),
    },
    {
      value: "resume",
      label: "Resume",
      description: "Continue from an optional checkpoint artifact.",
      enabled: hasAttempt && !active && status !== null && canResume(status),
      reason: reasonFor(
        hasAttempt && !active && status !== null && canResume(status),
        status !== null && normalizeStatus(status) === "succeeded"
          ? "A succeeded execution has nothing to resume; use Rerun or Reproduce."
          : null,
      ),
    },
    {
      value: "reproduce",
      label: "Reproduce",
      description: "Create a reproducibility verification execution.",
      enabled: hasAttempt && !active && status !== null && canReproduce(status),
      reason: reasonFor(hasAttempt && !active && status !== null && canReproduce(status), null),
    },
  ];
}

export function defaultExecutionMode(options: ExecutionModeOption[]): ExecutionModeValue {
  if (options.find((option) => option.value === "initial")?.enabled) return "initial";
  if (options.find((option) => option.value === "rerun")?.enabled) return "rerun";
  return options.find((option) => option.enabled)?.value ?? "rerun";
}

export function bypassCacheFor(mode: ExecutionModeValue, requested: boolean): boolean {
  return mode === "reproduce" || requested;
}

export function canHarvest(status: string): boolean {
  return isHarvestable(status);
}

export function isTerminalStatus(status: string): boolean {
  return isTerminal(status);
}
