import type { AttemptRead, RunAttempt, RunViewHost } from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";

import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import { MolqRunView } from "@/plugins/molq/MolqRunView";
import { molqExecutionKey } from "@/plugins/molq/queries";

const attempt: RunAttempt = {
  projectId: "protein-folding",
  experimentId: "exp-001",
  runId: "run-001",
  executionId: "e01",
  status: "succeeded",
  isLatest: true,
  isRunResult: true,
  dir: "projects/protein-folding/experiments/exp-001/runs/run-001/executions/e01",
};

const files = [
  { name: "train.err", relPath: "jobs/train.err", type: "file", size: 0 },
  { name: "train.sh", relPath: "jobs/train.sh", type: "file", size: 1024 },
];

const idle: AttemptRead<string> = {
  data: undefined,
  loading: false,
  error: null,
  refetch: () => {},
};

const host: RunViewHost = {
  attempt,
  rootFiles: new Set(),
  useAttemptText: () => idle,
  openFile: () => {},
};

const render = (record: Partial<ExecutionResponse> | null) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  if (record) {
    client.setQueryData(molqExecutionKey(attempt), {
      id: "e01",
      runId: "run-001",
      mode: "initial",
      status: "succeeded",
      createdAt: "2026-03-01T14:02:00Z",
      startedAt: "2026-03-01T14:05:00Z",
      finishedAt: "2026-03-01T14:58:00Z",
      ...record,
    });
  }
  return renderWorkbench(
    <QueryClientProvider client={client}>
      <RunViewHostProvider value={host}>
        <MolqRunView attempt={attempt} files={files} />
      </RunViewHostProvider>
    </QueryClientProvider>,
  );
};

describe("MolqRunView", () => {
  it("shows where the job ran, how long it waited and ran, and its files", () => {
    const html = render({
      executor: {
        backend: "molq",
        cluster_name: "hpc-slurm",
        scheduler: "slurm",
        scheduler_job_id: "421337",
      },
    });
    const text = html.container.textContent ?? "";
    expect(text).toContain("Job 421337");
    expect(text).toContain("hpc-slurm");
    expect(text).toContain("Waited 3 m");
    expect(text).toContain("Ran 53 m");
    // No stdout of the job was kept, so there is no tab for it.
    expect(html.getByRole("tab", { name: "Errors" })).toBeDefined();
    expect(html.queryByRole("tab", { name: "Job output" })).toBeNull();
  });

  it("says when the attempt has no job", () => {
    const html = render({ executor: { backend: "local" } });
    expect(html.container.textContent).toContain("No job for this attempt");
    expect(html.queryByRole("tab")).toBeNull();
  });
});

afterEach(cleanup);
