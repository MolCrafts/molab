/**
 * The project Metrics tab's reads: saved views (`config.metrics_views`), the
 * series of each run a view draws (the shared attempt-metrics read, so a run
 * drawn here and on its own Metrics tab is read once), and the metric readers
 * ingest uses.
 */

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { type MetricReaderTestResponse, type MetricsView, projectsApi } from "@/api/projects";
import { type AttemptRef, useAttemptSeries } from "@/app/state/useAttemptSeries";
import { getWorkspaceQueryScope } from "@/app/state/workspaceSwitchEvents";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import type { MetricsRun } from "./projectMetricsModel";

export const projectMetricsKeys = {
  views: (projectId: string) =>
    ["projects", getWorkspaceQueryScope(), projectId, "metrics-views"] as const,
  readers: (projectId: string) =>
    ["projects", getWorkspaceQueryScope(), projectId, "readers"] as const,
  readerTest: (projectId: string, name: string) =>
    ["projects", getWorkspaceQueryScope(), projectId, "readers", name, "test"] as const,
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

/** Each run's scalar series, by run id; `pending` / `failed` name the runs still out. */
export const useRunsSeries = (
  items: readonly MetricsRun[],
): {
  byRun: ReadonlyMap<string, ScalarSeries[]>;
  pending: ReadonlySet<string>;
  failed: ReadonlySet<string>;
} => {
  const refs = useMemo(
    () =>
      items.map((item): AttemptRef => {
        const attempt = item.run.executions.find((entry) => entry.executionId === item.executionId);
        return {
          projectId: item.run.projectId,
          experimentId: item.run.experimentId,
          runId: item.run.id,
          executionId: item.executionId,
          status: attempt?.status ?? item.status,
          finishedAt: attempt?.finishedAt,
        };
      }),
    [items],
  );
  const read = useAttemptSeries(refs);
  return useMemo(() => {
    const byRun = new Map<string, ScalarSeries[]>();
    const out = new Set<string>();
    const bad = new Set<string>();
    items.forEach((item, index) => {
      const series = read.series[index];
      if (series) byRun.set(item.run.id, series.series);
      if (read.pending[index]) out.add(item.run.id);
      if (read.failed[index] || read.unreadable[index]) bad.add(item.run.id);
    });
    return { byRun, pending: out, failed: bad };
  }, [items, read]);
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
