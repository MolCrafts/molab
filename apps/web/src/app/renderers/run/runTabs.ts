// The run page's tabs. A run URL names its tab (`?tab=`); Overview is the default.
// After the run's own views come the run views plugins contribute (MolPlot,
// MolVis, Molq), each under its contribution id.

import type { RunViewContribution } from "@molcrafts/molab-plugin";
import type { CoreObjectView, ObjectView } from "@/app/types";

export const RUN_TABS: readonly CoreObjectView[] = [
  "overview",
  "metrics",
  "workflow",
  "parameters",
  "files",
  "attempts",
];

/** The tab a view value shows under; a view nobody provides opens the Overview. */
export const runTabOf = (
  view: string | undefined,
  contributed: readonly Pick<RunViewContribution, "id">[] = [],
): ObjectView =>
  view && [...RUN_TABS, ...contributed.map((item) => item.id)].includes(view) ? view : "overview";
