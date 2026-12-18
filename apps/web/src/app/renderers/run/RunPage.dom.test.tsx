import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { RunArtifacts } from "@/app/renderers/run/RunArtifacts";
import { RunAssets } from "@/app/renderers/run/RunAssetsPanel";
import { RunMetrics } from "@/app/renderers/run/RunMetricsPanel";
import { RunOverview } from "@/app/renderers/run/RunOverview";
import { TaskClock } from "@/app/renderers/run/TaskClock";
import { runKeys } from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";

afterEach(cleanup);

const execution = (
  executionId: string,
  status: string,
  mode = "initial",
  error: ExecutionRecordSummary["error"] = null,
): ExecutionRecordSummary => ({
  executionId,
  mode,
  createdAt: "2026-03-01T12:00:00Z",
  startedAt: "2026-03-01T12:00:00Z",
  finishedAt: "2026-03-01T12:05:00Z",
  status,
  basedOnExecutionId: null,
  executor: {},
  environment: {},
  error,
});

const run = (history: ExecutionRecordSummary[]): RunSummary => ({
  id: "run-abc",
  name: "lr=0.001",
  path: "projects/proj-alpha/experiments/exp-001/runs/lr=0.001",
  status: (history.at(-1)?.status ?? "pending") as RunSummary["status"],
  summary: "",
  updatedAt: "2026-03-01T12:00:00Z",
  projectId: "proj-alpha",
  experimentId: "exp-001",
  definitionHash: "sha256:0123456789abcdef",
  experimentRevisionId: "rev-1",
  inputs: ["asset-in"],
  statusSummary: {
    total: history.length,
    active: 0,
    notStarted: history.length === 0,
    byStatus: {},
  },
  parameters: { lr: 0.001 },
  workflowSource: null,
  workflowSnapshot: null,
  startedAt: history[0]?.startedAt ?? null,
  finishedAt: history.at(-1)?.finishedAt ?? null,
  executionHistory: history,
  errorMessage: null,
});

/** A journal as the server sends it: `prepare` seeded from e01, then `simulate`. */
const journal = (simulate: Record<string, unknown>) => ({
  seeded_from: { prepare: { execution_id: "e01", ref: "sha256:aa" } },
  task_configs: [
    { id: "prepare", type: "fn", status: "completed" },
    {
      id: "simulate",
      type: "fn",
      executor: "process",
      started_at: "2026-03-01T12:01:00Z",
      finished_at: "2026-03-01T12:04:00Z",
      ...simulate,
    },
  ],
  links: [{ from: "prepare", to: "simulate" }],
});

const story = (node: ReactNode, seed: (client: QueryClient) => void = () => undefined) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  seed(client);
  return renderWorkbench(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
};

const journalKey = (executionId: string) =>
  runKeys.journal("proj-alpha", "exp-001", "run-abc", executionId);

const text = (html: { container: HTMLElement }): string => html.container.textContent ?? "";

describe("RunOverview on the overview template", () => {
  it("keeps failed tasks and attention in the compact overview", () => {
    const attempt = execution("e01", "failed");
    const html = story(
      <RunOverview
        compact
        run={run([attempt])}
        attempt={attempt}
        attemptMenu={null}
        outputs={null}
        onStart={() => undefined}
        figures={[{ name: "sample.mlp.vl.json", relPath: "sample.mlp.vl.json" }]}
      />,
      (client) =>
        client.setQueryData(
          journalKey("e01"),
          journal({ status: "failed", error: "RuntimeError: boom" }),
        ),
    );
    expect(html.getByRole("region", { name: "Tasks" }).textContent).toContain("simulate");
    expect(html.getByRole("region", { name: "Figures" }).textContent).toContain(
      "sample.mlp.vl.json",
    );
    expect(html.getByRole("region", { name: "Needs attention" }).textContent).toContain("boom");
    expect(html.queryByRole("region", { name: "Definition" })).toBeNull();
  });

  it("offers to start a run that has no attempt, and nothing else", () => {
    const html = story(
      <RunOverview
        attemptMenu={null}
        onStart={() => undefined}
        run={run([])}
        attempt={null}
        outputs={null}
      />,
    );
    expect(html.getByRole("region", { name: "Run overview" })).toBeDefined();
    expect(html.queryByRole("list", { name: "Headline" })).toBeNull();
    expect(html.getByRole("button", { name: "Start run" })).toBeDefined();
    expect(text(html)).not.toContain("Needs attention");
  });

  it("draws the attempt's tasks as the template's children, in order", () => {
    const history = [execution("e01", "cancelled"), execution("e02", "succeeded", "resume")];
    const html = story(
      <RunOverview
        attemptMenu={null}
        onStart={() => undefined}
        run={run(history)}
        attempt={history[1] ?? null}
        outputs={null}
        onOpenView={() => undefined}
        onPreviewTask={() => undefined}
      />,
      (client) => client.setQueryData(journalKey("e02"), journal({ status: "completed" })),
    );
    const headings = html.getAllByRole("heading").map((heading) => heading.textContent ?? "");
    const order = ["Status", "Structure", "Timeline", "Tasks", "Needs attention", "Definition"].map(
      (name) => headings.findIndex((heading) => heading.startsWith(name)),
    );
    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((left, right) => left - right)).toEqual(order);
    // The verdict leads, by its headline.
    expect(html.getByRole("region", { name: /^Succeeded in/ })).toBeDefined();
    // Tiles: the tasks done, a seeded task named as reused. The status is the verdict's alone.
    const tiles = html.getByRole("list", { name: "Headline" }).textContent ?? "";
    expect(tiles).not.toContain("Status");
    expect(tiles).toContain("1 reused from cache");
    // The tasks, in dependency order, with their executor.
    const structure = html.getByRole("list", { name: "Tasks in dependency order" });
    expect(structure.textContent?.indexOf("prepare")).toBeLessThan(
      structure.textContent?.indexOf("simulate") ?? -1,
    );
    expect(structure.textContent).toContain("process");
    expect(text(html)).toContain("2 tasks in 2 steps");
    expect(html.getByRole("button", { name: "Open Artifacts" })).toBeDefined();
    // Definition: the parameters, the chain, the attempts, the hash.
    expect(text(html)).toContain("lr =");
    expect(text(html)).toContain("prepare → simulate");
    expect(text(html)).toContain("sha256:0123…cdef");
    // The earlier attempt that did not succeed asks for attention.
    expect(text(html)).toContain("attempt e01");
  });

  it("lists what failed in the attempt the page shows", () => {
    const history = [
      execution("e01", "failed", "initial", { type: "WorkflowError", message: "scheduler died" }),
      execution("e02", "succeeded", "resume"),
    ];
    const html = story(
      <RunOverview
        attemptMenu={null}
        onStart={() => undefined}
        run={run(history)}
        attempt={history[0] ?? null}
        outputs={null}
      />,
      (client) =>
        client.setQueryData(
          journalKey("e01"),
          journal({ status: "failed", error: "RuntimeError: boom" }),
        ),
    );
    expect(html.getByRole("list", { name: "Headline" }).textContent).toContain("Wall time");
    expect(text(html)).toContain("RuntimeError: boom");
  });
});

describe("RunOverview of a live run with no tasks (a tracked run)", () => {
  const live = { ...execution("e01", "running"), finishedAt: null };
  const record = (k: string, s: number, v: number, minute: number) => ({
    t: "scalar",
    k,
    s,
    w: `2026-03-01T12:${String(minute).padStart(2, "0")}:00Z`,
    v,
  });
  const read: MetricsRead = {
    sources: [
      {
        path: "metrics.mlp.jsonl",
        format: "mlp_jsonl",
        label: "Molab metrics",
        revision: 1,
        tailable: true,
        records: [
          record("train/F_RMSE", 1, 1184, 0),
          record("train/F_RMSE", 10001, 792, 1),
          record("train/F_RMSE", 20001, 588, 2),
          record("eval/F_RMSE", 20001, 231.85, 3),
        ],
      },
    ],
    records: [],
  };
  read.records = read.sources.flatMap((source) => source.records);

  const overview = () =>
    story(
      <RunOverview
        attemptMenu={null}
        onStart={() => undefined}
        run={run([live])}
        attempt={live}
        outputs={null}
        onOpenView={() => undefined}
      />,
      (client) => {
        client.setQueryData(journalKey("e01"), null);
        client.setQueryData(runKeys.metrics("proj-alpha", "exp-001", "run-abc", "e01"), read);
      },
    );

  it("shows the metrics instead of empty task panels", () => {
    const html = overview();
    const headings = html.getAllByRole("heading").map((heading) => heading.textContent ?? "");
    for (const task of ["Status", "Structure", "Timeline", "Tasks", "Needs attention"]) {
      expect(headings).not.toContain(task);
    }
    expect(text(html)).not.toContain("recorded no tasks");
    const metrics = html.getByRole("region", { name: "Metrics" });
    // A one-sample metric is a latest value, at its step.
    const latest = html.getByRole("list", { name: "Latest values" }).textContent ?? "";
    expect(latest).toContain("eval/F_RMSE");
    expect(latest).toContain("232");
    expect(latest).toContain("step 20\u2009001");
    // A series is a chart whose heading carries its latest value.
    const series = html.getByRole("region", { name: "train/F_RMSE" });
    expect(metrics.contains(series)).toBe(true);
    expect(series.textContent).toContain("588");
    expect(html.getByRole("button", { name: "Open in Metrics" })).toBeDefined();
  });

  it("says Running once, takes Last activity from the metrics, and drops Progress", () => {
    const html = overview();
    expect(text(html).match(/Running/g)).toHaveLength(1);
    const tiles = html.getByRole("list", { name: "Headline" }).textContent ?? "";
    expect(tiles).not.toContain("Progress");
    expect(tiles).toContain("Last activity");
    expect(tiles).toContain("step 20\u2009001");
    expect(
      html.container.querySelector('time[datetime="2026-03-01T12:03:00.000Z"]'),
    ).not.toBeNull();
  });
});

describe("TaskClock", () => {
  const rows = [
    {
      key: "prepare",
      label: "prepare",
      status: "succeeded" as const,
      start: null,
      end: null,
      note: "reused",
      tip: "prepare",
    },
  ];

  it("names a task with a button only when it can preview it", () => {
    const plain = story(<TaskClock rows={rows} />);
    expect(plain.queryByRole("button", { name: /prepare/ })).toBeNull();
    expect(text(plain)).toContain("prepare");
    cleanup();
    const opened: string[] = [];
    const live = story(<TaskClock rows={rows} onPreviewTask={(id) => opened.push(id)} />);
    fireEvent.click(live.getByRole("button", { name: /prepare/ }));
    expect(opened).toEqual(["prepare"]);
  });
});

describe("RunMetrics", () => {
  const done = execution("e01", "succeeded");
  const read: MetricsRead = {
    sources: [
      {
        path: "out/simulate/thermo.log",
        format: "f",
        label: "F",
        revision: 1,
        tailable: false,
        records: [
          { t: "scalar", k: "temp", s: 0, v: 300, tags: { task: "simulate" } },
          { t: "scalar", k: "temp", s: 10, v: 301, tags: { task: "simulate" } },
        ],
      },
    ],
    records: [],
  };
  const metricsKey = runKeys.metrics("proj-alpha", "exp-001", "run-abc", "e01");

  it("lists scalar results and step series, and opens the full plot view", () => {
    const opened: string[] = [];
    const html = story(
      <RunMetrics
        run={run([done])}
        attempt={done}
        outputs={{ executionId: "e01", results: { rmse: 0.5, nested: { a: 1 } } }}
        plotView={{ label: "MolPlot", onOpen: () => opened.push("molplot") }}
      />,
      (client) => client.setQueryData(metricsKey, read),
    );
    expect(text(html)).toContain("thermo.log");
    expect(text(html)).toContain("rmse");
    expect(text(html)).not.toContain("nested");
    fireEvent.click(html.getByRole("button", { name: "Open in MolPlot" }));
    expect(opened).toEqual(["molplot"]);
  });

  it("says so when the attempt exposes no metric", () => {
    const html = story(
      <RunMetrics run={run([done])} attempt={done} outputs={{ executionId: "e01" }} />,
      (client) => client.setQueryData(metricsKey, { sources: [], records: [] }),
    );
    expect(text(html)).toContain("e01 reported no results");
    expect(html.queryByRole("button", { name: /^Open in/ })).toBeNull();
  });
});

describe("RunArtifacts", () => {
  const failed = execution("e01", "failed");
  const artifacts = (view: "files" | "log", onViewChange: (view: string) => void = () => {}) =>
    story(
      <RunArtifacts
        run={run([failed])}
        attempt={failed}
        outputs={{
          executionId: "e01",
          stderr: "traceback line",
          unregistered: [{ name: "run.log", relPath: "run.log", type: "file" }],
        }}
        outputsError={null}
        view={view}
        onViewChange={onViewChange}
        onStart={() => undefined}
      />,
    );

  it("opens a failed attempt's files on its evidence", () => {
    const html = artifacts("files");
    expect(html.getByRole("region", { name: "Artifacts" })).toBeDefined();
    expect(text(html)).toContain("written by attempt e01");
    expect(text(html)).toContain("traceback line");
  });

  it("holds the attempt's log viewer", () => {
    const html = artifacts("log");
    expect(text(html)).not.toContain("traceback line");
    expect(html.getByRole("group", { name: "Log stream" })).toBeDefined();
    expect(html.getByRole("button", { name: "run.log", pressed: true })).toBeDefined();
    expect(html.getByRole("button", { name: "stderr" })).toBeDefined();
  });
});

describe("RunAssets", () => {
  it("lists what the run consumed and what the attempt produced, as two groups", () => {
    const done = execution("e01", "succeeded");
    const html = story(
      <RunAssets
        run={run([done])}
        attempt={done}
        outputs={{
          executionId: "e01",
          assets: [
            {
              id: "asset-out",
              title: "trajectory",
              createdAt: "2026-03-01T12:00:00Z",
              ref: "molab:asset/asset-out",
              digest: "abc",
              size: 2_400_000,
              file: "trajectory.xyz",
              mediaType: "chemical/x-xyz",
              originKind: "execution",
              task: "simulate",
            },
          ],
        }}
        outputsError={null}
        assets={[]}
      />,
    );
    const headings = html.getAllByRole("heading").map((heading) => heading.textContent);
    expect(headings.indexOf("Consumed")).toBeLessThan(headings.indexOf("Produced"));
    expect(text(html)).toContain("1 asset the run opens");
    expect(text(html)).toContain("asset-in");
    expect(text(html)).toContain("1 asset registered by e01");
    expect(text(html)).toContain("trajectory.xyz");
    expect(text(html)).toContain("simulate");
  });
});
