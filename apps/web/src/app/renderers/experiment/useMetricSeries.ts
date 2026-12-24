/** The metrics of a list of runs, read in the order given up to the read limit. */

import { useMemo } from "react";
import { type MetricColumn, metricColumns } from "@/app/renderers/experiment/metricColumns";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import { MAX_SERIES_RUNS, useRunSeries } from "@/app/renderers/experiment/useRunSeries";
import type { RunSummary } from "@/app/types";

export interface MetricSeries {
  /** The runs the read covers; the others have no metrics here. */
  read: ReadonlySet<string>;
  series: ReadonlyMap<string, RunSeries>;
  columns: MetricColumn[];
}

export const useMetricSeries = (runs: readonly RunSummary[]): MetricSeries => {
  const sources = useMemo(
    () => runs.slice(0, MAX_SERIES_RUNS).map((run) => ({ run, label: run.id, color: "" })),
    [runs],
  );
  const { runs: loaded } = useRunSeries(sources, sources.length > 0);
  return useMemo(
    () => ({
      read: new Set(sources.map(({ run }) => run.id)),
      series: new Map(loaded.map((run) => [run.id, run])),
      columns: metricColumns(loaded),
    }),
    [sources, loaded],
  );
};
