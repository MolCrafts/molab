// Metric series of several runs, derived without React: which attempt of each
// run is read, and the shape a run's series take. The numbers are the ones a
// metric reader parsed in the browser; nothing is smoothed or resampled here.

import { normalizeStatus } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";

export interface RunSeries {
  id: string;
  label: string;
  color: string;
  series: readonly ScalarSeries[];
  /** Series keys in the order the run first recorded them. */
  order?: readonly string[];
  /** A series' declared unit (`tags.unit`), when it has one. */
  units?: ReadonlyMap<string, string>;
}

/** The attempt whose files are read: the latest that succeeded, else the latest. */
export const seriesAttemptOf = (run: Pick<RunSummary, "executionHistory">): string | null =>
  (
    [...run.executionHistory]
      .reverse()
      .find((attempt) => normalizeStatus(attempt.status) === "succeeded") ??
    run.executionHistory.at(-1)
  )?.executionId ?? null;
