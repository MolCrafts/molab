// The run page's tabs. A run URL names its tab (`?tab=`); Overview is the default.

/** The run's tabs, in order: Overview · Metrics · Parameters · Files · Attempts. */
export const RUN_TABS = ["overview", "metrics", "parameters", "files", "attempts"] as const;

export type RunTab = (typeof RUN_TABS)[number];

/** The tab a view value shows under; anything else opens the Overview. */
export const runTabOf = (view: string | undefined): RunTab =>
  (RUN_TABS as readonly string[]).includes(view ?? "") ? (view as RunTab) : "overview";
