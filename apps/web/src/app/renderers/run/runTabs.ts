// The run page's tabs, and which tab a view value belongs to. A run URL names
// a *view* (`?tab=`); most views are tabs, and the log lives inside one: the
// Artifacts tab, beside the attempt's files. Old links to the log still land
// where it is.

/** The run's own tabs, in order. Contributed run views follow after a rule. */
export const RUN_TABS = [
  "overview",
  "parameters",
  "metrics",
  "monitor",
  "artifacts",
  "assets",
  "executions",
] as const;

export type RunTab = (typeof RUN_TABS)[number];

/** The view that shows the attempt's log, inside Artifacts. */
export const LOG_VIEW = "logs";

/** The tab a view value shows under. A contributed run view is its own tab and is returned as is. */
export const runTabOf = (view: string): string => (view === LOG_VIEW ? "artifacts" : view);

/** The contributed view that draws an attempt's metrics in full; Metrics opens it. */
export const METRICS_PLOT_VIEW = "molplot";
