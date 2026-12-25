import { afterEach, describe, expect, it, rs } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { runsApi } from "@/api";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { formatDateTime } from "@/lib/format";
import { RunOverview } from "./RunOverview";

afterEach(() => {
  cleanup();
  rs.restoreAllMocks();
});

const frame = (node: ReactNode) =>
  renderWorkbench(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}
    >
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

const overview = (summary: RunSummary, events: string[] = []) =>
  frame(
    <RunOverview
      run={summary}
      attempt={summary.executionHistory.at(-1) ?? null}
      runs={[summary]}
      onOpenTab={(tab) => events.push(`tab:${tab}`)}
      onOpenLog={(id) => events.push(`log:${id}`)}
      onOpenRun={(id) => events.push(`run:${id}`)}
      onCancel={(attempt) => events.push(`cancel:${attempt.executionId}`)}
      onResume={() => events.push("resume")}
      onStart={() => events.push("start")}
      onChanged={() => events.push("changed")}
    />,
  );

describe("RunOverview", () => {
  it("says an interrupted attempt's cause and supersession, with no chart", () => {
    const events: string[] = [];
    overview(run(), events);
    const strip = screen.getByLabelText("Run readouts");
    expect(within(strip).getByText(formatDateTime("2026-12-17T08:41:00Z"))).toBeTruthy();
    expect(within(strip).getByText("Superseded by a rerun")).toBeTruthy();
    const banner = screen.getByRole("region", { name: "Interrupted, attempt e01" });
    expect(banner.textContent).toContain("Lost contact");
    expect(banner.textContent).toContain("Superseded: rerun 6853500 with the same parameters");
    expect(document.querySelector("canvas, .vega-embed")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open rerun 6853500" }));
    fireEvent.click(screen.getByRole("button", { name: "Open log of e01" }));
    expect(events).toEqual(["run:r6853500", "log:e01"]);
  });

  it("marks the run resolved, says by whom, and undoes it", async () => {
    const now = new Date().toISOString();
    const resolve = rs.spyOn(runsApi, "resolveRun").mockResolvedValue({
      attention: "resolved",
      resolution: { executionId: "e01", resolvedAt: now, resolvedBy: "Molab UI" },
    } as never);
    const reopen = rs
      .spyOn(runsApi, "reopenRun")
      .mockResolvedValue({ attention: "open", resolution: null } as never);
    overview(run());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark resolved" }));
    });
    expect(resolve).toHaveBeenCalledWith("distil-mace-les", "peo-gen0", "r6843335");
    const banner = screen.getByRole("region", { name: "Interrupted, attempt e01" });
    expect(within(banner).getByText(/Resolved by you, just now/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark resolved" })).toBeNull();
    await act(async () => {
      fireEvent.click(within(banner).getByRole("button", { name: "Undo" }));
    });
    expect(reopen).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Mark resolved" })).toBeTruthy();
  });

  it("offers a stopped run Continue training and its reason, not a banner", () => {
    const stopped: ExecutionRecordSummary = {
      ...interrupted,
      status: "succeeded",
      displayStatus: "stopped",
      error: null,
      outcomeReason: "Stopped at step 500\u2009000: the stop rule was not met.",
    };
    const events: string[] = [];
    overview(run({ executionHistory: [stopped], attention: null, supersededBy: null }), events);
    expect(screen.queryByRole("region", { name: /attempt e01/ })).toBeNull();
    // The verdict, and the attempt's own line.
    expect(
      screen.getAllByText(/^Stopped at step 500.000: the stop rule was not met\.$/),
    ).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Continue training…" }));
    expect(events).toEqual(["resume"]);
  });
});
