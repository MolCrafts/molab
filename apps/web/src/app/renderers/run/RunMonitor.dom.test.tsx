import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { ExecutionMonitor, REPORTED_SOURCE } from "@/app/renderers/run/RunMonitor";
import { runKeys } from "@/app/state/entityQueries";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";

afterEach(cleanup);

const ids = ["proj-alpha", "exp-001", "run-abc", "e01"] as const;

const source = (path: string, key: string): MetricsRead["sources"][number] => ({
  path,
  format: "f",
  label: "F",
  revision: 1,
  tailable: false,
  records: [
    { t: "scalar", k: key, s: 0, v: 1, tags: { task: "simulate" } },
    { t: "scalar", k: key, s: 10, v: 2, tags: { task: "simulate" } },
  ],
});

/** A sealed attempt: every read is seeded under the key the monitor reads once. */
const monitor = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData([...runKeys.all, ...ids, "record"], {
    id: "e01",
    mode: "initial",
    createdAt: "2026-03-01T12:00:00Z",
    startedAt: "2026-03-01T12:00:00Z",
    finishedAt: "2026-03-01T12:05:00Z",
    status: "succeeded",
  });
  const sources = [source("out/simulate/thermo.log", "temp"), source(REPORTED_SOURCE, "loss")];
  client.setQueryData([...runKeys.metrics(...ids), "monitor", "sealed", []], {
    sources,
    records: sources.flatMap((item) => item.records),
  });
  client.setQueryData([...runKeys.journal(...ids), "sealed"], null);
  client.setQueryData([...runKeys.outputs(...ids), "sealed"], {
    executionId: "e01",
    results: { rmse: 0.5 },
  });
  return renderWorkbench(
    <QueryClientProvider client={client}>
      <ExecutionMonitor ids={ids} />
    </QueryClientProvider>,
  );
};

describe("ExecutionMonitor", () => {
  it("opens on the task-reported metrics and offers the other sources", () => {
    const html = monitor();
    expect(html.getByRole("region", { name: "Run monitor" })).toBeDefined();
    const select = html.getByRole("combobox", { name: "Metric source" }) as HTMLSelectElement;
    expect(select.value).toBe(REPORTED_SOURCE);
    expect(select.textContent).toContain("Task-reported metrics");
  });

  it("shows what a sealed attempt left in Results", () => {
    const html = monitor();
    fireEvent.click(html.getByRole("tab", { name: "Results" }));
    expect(html.getByRole("heading", { name: "Result values" })).toBeDefined();
    expect(html.container.textContent).toContain("rmse");
  });
});
