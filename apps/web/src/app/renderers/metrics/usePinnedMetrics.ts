/**
 * The project's pinned metrics: the panels of its first saved metrics view, so
 * a metric pinned on a run is pinned on its experiment and project too, for
 * everyone who opens them.
 */

import { useCallback, useMemo } from "react";
import type { MetricsView } from "@/api/projects";
import { useMetricsViews } from "@/app/renderers/project/metrics/useProjectMetrics";
import { BY_RUN } from "./runParameters";

export interface PinnedMetrics {
  has: (metric: string) => boolean;
  toggle: (metric: string) => void;
  /** Pins are being read or saved, or this user may not write. */
  disabled: boolean;
  /** Why the last change was not saved. */
  error: string | null;
}

const firstView = (panels: MetricsView["panels"]): MetricsView => ({
  name: "Pinned",
  rowsBy: BY_RUN,
  panels,
});

/** The saved views with one metric pinned or unpinned in the first of them. */
export const togglePin = (views: readonly MetricsView[], metric: string): MetricsView[] => {
  const [view, ...rest] = views;
  if (!view) return [firstView([{ metric }])];
  const panels = view.panels ?? [];
  const pinned = panels.some((panel) => panel.metric === metric);
  return [
    {
      ...view,
      panels: pinned ? panels.filter((panel) => panel.metric !== metric) : [...panels, { metric }],
    },
    ...rest,
  ];
};

export const usePinnedMetrics = (
  projectId: string,
  /** Why this user may not write; null when they may. */
  writeDeniedReason: string | null,
): PinnedMetrics => {
  const { query, save } = useMetricsViews(projectId);
  const views = query.data;
  const pinned = useMemo(
    () => new Set((views?.[0]?.panels ?? []).map((panel) => panel.metric)),
    [views],
  );
  const { mutate } = save;
  const toggle = useCallback(
    (metric: string) => {
      if (views) mutate(togglePin(views, metric));
    },
    [views, mutate],
  );
  const failure = save.error ?? query.error;
  return {
    has: (metric) => pinned.has(metric),
    toggle,
    disabled: writeDeniedReason !== null || !views || save.isPending,
    error: failure ? (failure instanceof Error ? failure.message : String(failure)) : null,
  };
};
