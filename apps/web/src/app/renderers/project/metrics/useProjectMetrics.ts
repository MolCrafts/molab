/**
 * The project Metrics tab's reads: saved views (`config.metrics_views`), the
 * series of each run a view draws (read in the browser, as the run Metrics
 * tab reads them), and the metric readers ingest uses.
 */

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { type MetricReaderTestResponse, type MetricsView, projectsApi } from "@/api/projects";
import { getWorkspaceQueryScope } from "@/app/state/workspaceSwitchEvents";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { readExecutionMetrics } from "@/plugins/molplot/read-metrics";
import { buildScalarSeries, type ScalarSeries } from "@/plugins/molplot/scalar-series";
import type { MetricsRun } from "./projectMetricsModel";

/** A point every 1000 steps: a teacher MD's density keeps its wiggle, a monitor every record. */
const STEP_INTERVAL = 1000;

export const projectMetricsKeys = {
  views: (projectId: string) =>
    ["projects", getWorkspaceQueryScope(), projectId, "metrics-views"] as const,
  readers: (projectId: string) =>
    ["projects", getWorkspaceQueryScope(), projectId, "readers"] as const,
  readerTest: (projectId: string, name: string) =>
    ["projects", getWorkspaceQueryScope(), projectId, "readers", name, "test"] as const,
  /** `readers` is the contribution generation: a reader plugin that loads late re-reads. */
  series: (item: MetricsRun, readers: number) =>
    [
      "runs",
      getWorkspaceQueryScope(),
      item.run.projectId,
      item.run.experimentId,
      item.run.id,
      item.executionId,
      "metrics",
      STEP_INTERVAL,
      readers,
    ] as const,
};

export const useMetricsViews = (projectId: string) => {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: projectMetricsKeys.views(projectId),
    queryFn: () => projectsApi.listMetricsViews(projectId),
    enabled: Boolean(projectId),
  });
  const save = useMutation({
    mutationFn: (views: MetricsView[]) => projectsApi.putMetricsViews(projectId, views),
    onSuccess: (views) => client.setQueryData(projectMetricsKeys.views(projectId), views),
  });
  return { query, save };
};

const combine = (
  results: readonly { data?: ScalarSeries[]; isPending: boolean; isError: boolean }[],
) => ({
  series: results.map((result) => result.data ?? null),
  pending: results.map((result) => result.isPending),
  failed: results.map((result) => result.isError),
});

/** Each run's scalar series, by run id; `pending` / `failed` name the runs still out. */
export const useRunsSeries = (
  items: readonly MetricsRun[],
): {
  byRun: ReadonlyMap<string, ScalarSeries[]>;
  pending: ReadonlySet<string>;
  failed: ReadonlySet<string>;
} => {
  // Which files are read is the registered readers' call; until a lazily
  // loaded reader plugin registers, a read finds nothing it can claim.
  const readers = useContributionGeneration();
  const { series, pending, failed } = useQueries({
    queries: items.map((item) => ({
      queryKey: projectMetricsKeys.series(item, readers),
      queryFn: async () =>
        buildScalarSeries(
          (
            await readExecutionMetrics(
              {
                projectId: item.run.projectId,
                experimentId: item.run.experimentId,
                runId: item.run.id,
                executionId: item.executionId,
              },
              { stepInterval: STEP_INTERVAL },
            )
          ).records,
        ),
      staleTime: 60_000,
    })),
    combine,
  });
  return useMemo(() => {
    const byRun = new Map<string, ScalarSeries[]>();
    const out = new Set<string>();
    const bad = new Set<string>();
    items.forEach((item, index) => {
      const read = series[index];
      if (read) byRun.set(item.run.id, read);
      if (pending[index]) out.add(item.run.id);
      if (failed[index]) bad.add(item.run.id);
    });
    return { byRun, pending: out, failed: bad };
  }, [items, series, pending, failed]);
};

const testsOf = (results: readonly { data?: MetricReaderTestResponse }[]) =>
  results.map((result) => result.data ?? null);

export const useReaders = (projectId: string, enabled = true) =>
  useQuery({
    queryKey: projectMetricsKeys.readers(projectId),
    queryFn: () => projectsApi.listReaders(projectId),
    enabled: Boolean(projectId) && enabled,
  });

/**
 * A dry run of each reader that matches a file: what it feeds. Bounded on the
 * server (a few thousand records a file) and cached for the session.
 */
export const useReaderTests = (
  projectId: string,
  names: readonly string[],
  enabled: boolean,
): ReadonlyMap<string, MetricReaderTestResponse> => {
  const data = useQueries({
    queries: names.map((name) => ({
      queryKey: projectMetricsKeys.readerTest(projectId, name),
      queryFn: () => projectsApi.testReader(projectId, name),
      enabled,
      staleTime: Number.POSITIVE_INFINITY,
    })),
    combine: testsOf,
  });
  return useMemo(() => {
    const map = new Map<string, MetricReaderTestResponse>();
    names.forEach((name, index) => {
      const test = data[index];
      if (test) map.set(name, test);
    });
    return map;
  }, [names, data]);
};
