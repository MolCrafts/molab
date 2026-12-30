import { afterEach, describe, expect, it, rs } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { runsApi } from "@/api";
import { executionJournalQueryOptions } from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { RunOverview } from "./RunOverview";

afterEach(() => {
  cleanup();
  rs.restoreAllMocks();
});

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });

const frame = (node: ReactNode, client: QueryClient) =>
  renderWorkbench(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );

// train-monitor 6843335 of distil-mace-les: interrupted, superseded by rerun 6853500.
const interrupted: ExecutionRecordSummary = {
  executionId: "e01",
  mode: "initial",
  createdAt: "2026-12-16T23:49:00Z",
  startedAt: "2026-12-16T23:49:00Z",
  finishedAt: "2026-12-17T12:15:00Z",
  status: "failed",
  displayStatus: "interrupted",
  basedOnExecutionId: null,
  executor: { kind: "local", host: "n239" },
  environment: {},
  error: {
    type: "ZombieRun",
    message: "heartbeat is 9240s old (threshold 600s)",
    heartbeat_at: "2026-12-17T08:41:00Z",
  },
};

const run = (over: Partial<RunSummary> = {}): RunSummary =>
  ({
    id: "r6843335",
    name: "r6843335",
    title: "train-monitor · peo_dp25_n25 · 100k",
    path: "projects/distil-mace-les/experiments/peo-gen0/runs/r6843335",
    status: "failed",
    summary: "",
    updatedAt: "",
    projectId: "distil-mace-les",
    experimentId: "peo-gen0",
    definitionHash: "sha256:abc",
    parameters: { kind: "train-monitor", system: "peo_dp25_n25", min_step: 100000, job: "6843335" },
    executionHistory: [interrupted],
    attention: "open",
    resolution: null,
    supersededBy: { runId: "r6853500", jobLabel: "6853500", status: "succeeded" },
    ...over,
  }) as RunSummary;

const overview = (summary: RunSummary, events: string[] = [], client = newClient()) =>
  frame(
    <RunOverview
      run={summary}
      attempt={summary.executionHistory.at(-1) ?? null}
      runs={[summary]}
      onOpenAttempt={(id) => events.push(`attempt:${id}`)}
      onOpenAttempts={() => events.push("attempts")}
      onOpenLog={(id) => events.push(`log:${id}`)}
      onOpenRun={(id) => events.push(`run:${id}`)}
      onStart={() => events.push("start")}
      onChanged={() => events.push("changed")}
    />,
    client,
  );

describe("RunOverview", () => {
  it("says why an interrupted attempt ended and which rerun replaced it", () => {
    const events: string[] = [];
    overview(run(), events);
    const attention = screen.getByRole("region", { name: "Needs attention" });
    expect(attention.textContent).toContain("Lost contact on n239.");
    expect(attention.textContent).toContain("Superseded: rerun 6853500");
    fireEvent.click(within(attention).getByRole("button", { name: "Open rerun 6853500" }));
    expect(events).toEqual(["run:r6853500"]);
  });

  it("marks the run resolved, and a resolved one open again", async () => {
    const resolve = rs.spyOn(runsApi, "resolveRun").mockResolvedValue({} as never);
    const reopen = rs.spyOn(runsApi, "reopenRun").mockResolvedValue({} as never);
    const coords = ["distil-mace-les", "peo-gen0", "r6843335"];
    overview(run());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark resolved" }));
    });
    expect(resolve.mock.calls).toEqual([coords]);
    cleanup();
    overview(
      run({
        attention: "resolved",
        resolution: {
          executionId: "e01",
          resolvedAt: new Date().toISOString(),
          resolvedBy: "Molab UI",
        },
      }),
    );
    expect(screen.getByText("Resolved by you, just now")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    });
    expect(reopen.mock.calls).toEqual([coords]);
  });

  it("gives a stopped attempt's reason", () => {
    const stopped: ExecutionRecordSummary = {
      ...interrupted,
      status: "succeeded",
      displayStatus: "stopped",
      error: null,
      outcomeReason: "Stopped at step 500: the stop rule was not met.",
    };
    overview(run({ executionHistory: [stopped], attention: null, supersededBy: null }));
    expect(screen.getByText("Stopped at step 500: the stop rule was not met.")).toBeTruthy();
  });

  it("times a reused task by the attempt that ran it", () => {
    const resumed: ExecutionRecordSummary = {
      ...interrupted,
      executionId: "e02",
      mode: "resume",
      basedOnExecutionId: "e01",
      status: "succeeded",
      displayStatus: null,
      error: null,
    };
    const client = newClient();
    const key = (id: string) =>
      executionJournalQueryOptions("distil-mace-les", "peo-gen0", "r6843335", id).queryKey;
    const melt = (started_at: string, finished_at: string, extra = {}) => ({
      task_configs: [{ task_id: "melt", status: "completed", started_at, finished_at, ...extra }],
    });
    client.setQueryData(key("e01"), melt("2026-12-16T23:49:00Z", "2026-12-16T23:49:18Z") as never);
    client.setQueryData(
      key("e02"),
      melt("2026-12-17T13:00:00Z", "2026-12-17T13:00:00Z", { seeded_from: "e01" }) as never,
    );
    overview(run({ executionHistory: [interrupted, resumed], attention: null }), [], client);
    const tasks = screen.getByRole("region", { name: "Tasks" });
    expect(tasks.textContent).toContain("from e01");
    expect(within(tasks).getByText("18 s")).toBeTruthy();
  });
});
