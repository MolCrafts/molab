import type { AttemptRead, RunAttempt, RunViewHost } from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import type { ExecutionJobResponse } from "@/api/generated/models/ExecutionJobResponse";
import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import { MolqRunView } from "@/plugins/molq/MolqRunView";
import { molqExecutionKey, molqJobKey } from "@/plugins/molq/queries";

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

const render = (
  record: Partial<ExecutionResponse> | null,
  job?: ExecutionJobResponse,
  listed = files,
) => {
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
    client.setQueryData(
      [...molqJobKey(attempt), record.status ?? "succeeded"],
      job ?? { state: "unknown" },
    );
  }
  return renderWorkbench(
    <QueryClientProvider client={client}>
      <RunViewHostProvider value={host}>
        <MolqRunView attempt={attempt} files={listed} />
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

  it("says why a job waits, when it should start and what it asked for", () => {
    const html = render(
      {
        status: "queued",
        startedAt: null,
        finishedAt: null,
        executor: {
          backend: "molq",
          target: "hpc",
          job_id: "7",
          job: { time: "12h", cpus: 4, partition: "cpu", account: "naiss" },
        },
      },
      { state: "queued", reason: "Priority", estimatedStartAt: "2026-03-01T20:00:00Z" },
      [],
    );
    const text = html.container.textContent ?? "";
    for (const said of ["Priority", "Expected to start", "Limit 12h", "4 CPUs", "cpu", "naiss"])
      expect(text).toContain(said);
    expect(text).toContain("Output appears here once the job starts.");
  });

  it("says what ended a job, and when its scheduler cannot be asked", () => {
    const executor = { backend: "molq", target: "hpc", job_id: "7", job: { time: "1h" } };
    const ended = render(
      { status: "failed", executor },
      { state: "failed", failureReason: "timeout" },
    );
    expect(ended.container.textContent).toContain("Timeout");
    expect(ended.container.textContent).toContain("Ran 53 m of 1h");
    cleanup();
    const away = render(
      { status: "queued", startedAt: null, finishedAt: null, executor },
      { state: "unknown", error: "log in to hpc first" },
    );
    expect(away.container.textContent).toContain("Could not ask hpc about this job.");
  });

  it("says that a refused job was not submitted, and why", () => {
    const html = render({
      status: "failed",
      executor: { backend: "molq", target: "hpc", job: { account: "nobody" } },
      error: { type: "MolqError", message: "Invalid account" },
    });
    const text = html.container.textContent ?? "";
    expect(text).toContain("Not submitted");
    expect(text).toContain("Invalid account");
    expect(text).not.toContain("Started");
  });

  it("says that a submission is not confirmed yet", () => {
    const html = render({
      status: "queued",
      executor: { backend: "molq", target: "hpc", submission_outcome: "unknown" },
    });
    expect(html.container.textContent ?? "").toContain("Submission not confirmed");
  });

  it("says when the attempt has no job", () => {
    const html = render({ executor: { backend: "local" } });
    expect(html.container.textContent).toContain("No job for this attempt");
    expect(html.queryByRole("tab")).toBeNull();
  });
});

afterEach(cleanup);
