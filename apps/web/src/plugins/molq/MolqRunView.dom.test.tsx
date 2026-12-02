import type { AttemptRead, RunAttempt, RunViewHost } from "@molcrafts/molab-plugin";
import { RunViewHostProvider } from "@molcrafts/molab-plugin";
import { afterEach, describe, expect, it } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";

import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import { MAX_LINES, MolqFileText, textLines } from "@/plugins/molq/MolqFileText";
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
  it("shows the job first: verdict, duration, lifetime and submission facts", () => {
    const html = render({
      executor: {
        backend: "molq",
        cluster_name: "hpc-slurm",
        scheduler: "slurm",
        scheduler_job_id: "421337",
        target: "hpc-slurm",
      },
    });
    expect(html.container.textContent).toContain("Job 421337 on hpc-slurm");
    expect(html.container.textContent).toContain("53m");
    expect(html.getByRole("region", { name: "Lifetime" })).toBeDefined();
    expect(html.getByRole("region", { name: "Submission" })).toBeDefined();
    expect(html.container.textContent).toContain("Cluster");
    expect(html.container.textContent).toContain("Job id");
    // The files: the job, then the script before its stderr, with sizes.
    expect((html.container.textContent ?? "").indexOf("Job 421337")).toBeLessThan(
      (html.container.textContent ?? "").indexOf("jobs/train.sh"),
    );
    expect((html.container.textContent ?? "").indexOf("jobs/train.sh")).toBeLessThan(
      (html.container.textContent ?? "").indexOf("jobs/train.err"),
    );
    expect(html.container.textContent).toContain("1.0 KB");
    // No old chrome: tabs, banners or the Field / Value table.
    expect(html.container.textContent).not.toContain("Selected execution");
    expect(html.container.textContent).not.toContain("Field");
  });

  it("says when the attempt did not run through Molq", () => {
    const html = render({ executor: { backend: "local" } });
    expect(html.container.textContent).toContain("Not a Molq attempt");
    expect(html.container.textContent).not.toContain("Lifetime");
  });

  it("is loading until the record arrives", () => {
    expect(render(null).getByRole("status").getAttribute("aria-busy")).toBe("true");
  });
});

describe("MolqFileText", () => {
  it("numbers lines and marks error lines", () => {
    const html = renderWorkbench(
      <MolqFileText text={"step 1\nslurmstepd: error: task exited\n"} />,
    );
    expect(html.getAllByRole("listitem")).toHaveLength(2);
    expect(html.getByRole("listitem", { name: "Line 2, error" }).textContent).toContain(
      "slurmstepd: error",
    );
  });

  it("shows the tail of a long file with its true line numbers", () => {
    const text = Array.from({ length: MAX_LINES + 10 }, (_, i) => `line ${i + 1}`).join("\n");
    const html = renderWorkbench(<MolqFileText text={text} />);
    expect(html.container.textContent).toContain("Lines 1–10 are not shown");
    expect(html.getByRole("listitem", { name: `Line ${MAX_LINES + 10}` })).toBeDefined();
    expect(html.queryByRole("listitem", { name: "Line 10" })).toBeNull();
  });

  it("drops only the empty line after a final newline", () => {
    expect(textLines("a\nb\n")).toEqual(["a", "b"]);
    expect(textLines("a\n\n")).toEqual(["a", ""]);
  });
});

afterEach(cleanup);
