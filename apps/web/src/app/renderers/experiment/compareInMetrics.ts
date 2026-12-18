/**
 * Compare is a mode of an experiment's Metrics tab (owner decision 3): the
 * runs ticked in any Runs table open that experiment's Metrics showing only
 * them, overlaid. The set lives in the URL (`…/metrics?compare=id1,id2`), so
 * a link, Back and a reload keep it, and nothing is stored anywhere else.
 *
 * A comparison never spans experiments: the overlay is one experiment's
 * Metrics. A selection that does is refused with the reason, which the
 * selection bar shows beside the disabled button and as its tooltip.
 */

import { useCallback } from "react";
import { type NavigateFunction, useNavigate } from "react-router-dom";
import { experimentPath } from "@/app/entities/paths";
import { buildRunLabel } from "@/lib/format";

/** The search parameter that carries the compared run ids. */
export const COMPARE_PARAM = "compare";

/** Which experiment's Metrics a comparison opens in. */
export interface ExperimentRef {
  projectId: string;
  experimentId: string;
}

/** The Metrics URL of a comparison: `…/experiments/e/metrics?compare=r1,r2`. */
export const compareInMetricsPath = (ref: ExperimentRef, runIds: readonly string[]): string => {
  const base = experimentPath(ref.projectId, ref.experimentId, "metrics");
  const ids = [...new Set(runIds.filter(Boolean))];
  return ids.length > 0
    ? `${base}?${new URLSearchParams({ [COMPARE_PARAM]: ids.join(",") })}`
    : base;
};

/** The compared run ids a Metrics URL carries; empty when it is the plain Metrics view. */
export const comparedRunIds = (search: URLSearchParams): string[] => [
  ...new Set(
    (search.get(COMPARE_PARAM) ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  ),
];

/** Open `ref`'s Metrics tab comparing `runIds`, with a router `navigate`. */
export const openCompareInMetrics = (
  navigate: NavigateFunction,
  ref: ExperimentRef,
  runIds: readonly string[],
): void => {
  void navigate(compareInMetricsPath(ref, runIds));
};

/**
 * `openCompareInMetrics(experimentRef, runIds)` bound to the router: what a
 * Runs table's "Compare N in Metrics" calls.
 */
export const useOpenCompareInMetrics = (): ((
  ref: ExperimentRef,
  runIds: readonly string[],
) => void) => {
  const navigate = useNavigate();
  return useCallback(
    (ref: ExperimentRef, runIds: readonly string[]) => openCompareInMetrics(navigate, ref, runIds),
    [navigate],
  );
};

/** As much of a selected run as the check needs. */
export interface ComparableRun {
  id: string;
  projectId: string;
  experimentId: string;
  parameters?: Readonly<Record<string, unknown>> | null;
  name?: string;
}

export type CompareCheck =
  | { ok: true; ref: ExperimentRef; runIds: string[] }
  | { ok: false; reason: string };

const runWords = (run: ComparableRun): string => {
  const { label, jobId } = buildRunLabel(run.parameters, run.name ?? run.id);
  return jobId ? `${label} ${jobId}` : label;
};

const listed = (parts: readonly string[]): string =>
  parts.length <= 1
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/**
 * Whether `runs` can be compared, and where: at least two runs, all of one
 * experiment. The refusal names each experiment with its first selected run,
 * "The selection spans gen0 (train-monitor · 1M 6761217) and peo-gen0 (…)".
 */
export const checkCompareSelection = (
  runs: readonly ComparableRun[],
  experimentName: (experimentId: string) => string,
): CompareCheck => {
  if (runs.length < 2) return { ok: false, reason: "Tick at least two runs to compare them." };
  const first = new Map<string, ComparableRun>();
  for (const run of runs) if (!first.has(run.experimentId)) first.set(run.experimentId, run);
  if (first.size > 1) {
    const spans = [...first.values()].map(
      (run) => `${experimentName(run.experimentId)} (${runWords(run)})`,
    );
    return {
      ok: false,
      reason: `Compare overlays runs in one experiment's Metrics. The selection spans ${listed(spans)}. Keep runs from one experiment.`,
    };
  }
  const only = runs[0] as ComparableRun;
  return {
    ok: true,
    ref: { projectId: only.projectId, experimentId: only.experimentId },
    runIds: runs.map((run) => run.id),
  };
};
