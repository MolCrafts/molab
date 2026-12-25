import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { QueryClient, QueryClientProvider, useQueries } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { runsApi } from "@/api";
import { useAttemptMetrics } from "@/app/renderers/run/useAttemptMetrics";
import {
  registerMetricReaderContribution,
  unregisterMetricReaderContribution,
} from "@/lib/contribution-runtime";
import { resetPluginPreferencesForTests, setPluginEnabled } from "@/lib/plugin-preferences";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "./attemptMetricsQuery";

/**
 * The reader race at its source: a sealed attempt read before its metric
 * reader registered must be read again once the reader arrives, by every
 * view that reads it (run Overview and Metrics, experiment Metrics).
 */

const run = { projectId: "p", experimentId: "e", id: "r" };
const sealed = { executionId: "e01", status: "succeeded" };
const coords = { projectId: "p", experimentId: "e", runId: "r", executionId: "e01" };
const LISTING = {
  nodes: [{ name: "metrics.mlp.jsonl", relPath: "metrics.mlp.jsonl", type: "file", size: 64 }],
  dirs: [],
} as unknown as Awaited<ReturnType<typeof runsApi.getRunFiles>>;

const reader = {
  id: "test:mlp-jsonl",
  format: "mlp_jsonl",
  label: "metrics",
  patterns: ["**/*.mlp.jsonl"],
  read: async () => [{ t: "scalar", k: "eval/F_RMSE", s: 100000, v: 348 }],
};

const wrapper =
  (client: QueryClient) =>
  ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

beforeEach(() => {
  // The real molrs plugin loads WASM; the test contributes its own reader.
  setPluginEnabled("molrs", false);
  rs.spyOn(runsApi, "getRunFileText").mockResolvedValue({
    content: '{"t":"scalar","k":"eval/F_RMSE","s":100000,"v":348}',
    size: 64,
  } as Awaited<ReturnType<typeof runsApi.getRunFileText>>);
});

afterEach(() => {
  cleanup();
  unregisterMetricReaderContribution(reader.id);
  resetPluginPreferencesForTests();
  rs.restoreAllMocks();
});

describe("attempt metrics and the reader race", () => {
  it("reads a sealed attempt again when its reader registers after a read that claimed nothing", async () => {
    const listing = rs.spyOn(runsApi, "getRunFiles").mockResolvedValue(LISTING);
    const { result } = renderHook(() => useAttemptMetrics(run, sealed), {
      wrapper: wrapper(client()),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.records).toEqual([]);

    act(() => registerMetricReaderContribution(reader));
    await waitFor(() => expect(result.current.data?.records).toHaveLength(1));
    expect(listing).toHaveBeenCalledTimes(2);
  });

  it("does not keep a read that was in flight when the reader registered", async () => {
    // The attempt has a solver log an early reader claims and the metrics file
    // nobody claims yet. The first read is still fetching the log when the
    // metrics reader registers; it must not stand as the attempt's answer.
    const lammps = {
      id: "test:lammps",
      format: "lammps_log",
      label: "log.lammps",
      patterns: ["**/log.lammps"],
      read: async () => [{ t: "scalar", k: "thermo/Temp", s: 0, v: 300 }],
    };
    registerMetricReaderContribution(lammps);
    rs.spyOn(runsApi, "getRunFiles").mockResolvedValue({
      ...LISTING,
      nodes: [
        ...(LISTING.nodes ?? []),
        { name: "log.lammps", relPath: "log.lammps", type: "file" },
      ],
    } as typeof LISTING);
    const logs: Array<() => void> = [];
    const text = { content: "x", size: 1 } as Awaited<ReturnType<typeof runsApi.getRunFileText>>;
    rs.spyOn(runsApi, "getRunFileText").mockImplementation(
      (_p, _e, _r, _x, path) =>
        (path === "log.lammps"
          ? new Promise((resolve) => logs.push(() => resolve(text)))
          : Promise.resolve(text)) as never,
    );
    const { result } = renderHook(() => useAttemptMetrics(run, sealed), {
      wrapper: wrapper(client()),
    });
    await waitFor(() => expect(logs).toHaveLength(1));
    act(() => registerMetricReaderContribution(reader));
    await act(async () => {
      for (const resolve of logs) resolve();
    });
    await waitFor(() => {
      for (const resolve of logs) resolve();
      expect(result.current.data?.records.map((record) => record.k).sort()).toEqual([
        "eval/F_RMSE",
        "thermo/Temp",
      ]);
    });
    unregisterMetricReaderContribution(lammps.id);
  });

  it("shares one read between the run views and experiment Metrics", async () => {
    registerMetricReaderContribution(reader);
    const listing = rs.spyOn(runsApi, "getRunFiles").mockResolvedValue(LISTING);
    const { result } = renderHook(
      () => {
        const runView = useAttemptMetrics(run, sealed);
        const readerIds = useMetricReaderIds();
        const experiment = useQueries({
          queries: [attemptMetricsQueryOptions(coords, readerIds)],
        });
        return { runView, experiment: experiment[0] };
      },
      { wrapper: wrapper(client()) },
    );
    await waitFor(() => expect(result.current.experiment?.data?.records).toHaveLength(1));
    expect(result.current.runView.data?.records).toHaveLength(1);
    expect(listing).toHaveBeenCalledTimes(1);
  });
});
