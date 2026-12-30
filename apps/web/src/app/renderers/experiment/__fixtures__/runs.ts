// Test fixtures: runs of a generic two-parameter sweep (`alpha` × `mode`).

import type { ExecutionRecordSummary, RunSummary } from "@/app/types";

export const attempt = (
  executionId: string,
  status: string,
  startedAt: string | null = "2026-03-01T12:00:00Z",
  finishedAt: string | null = "2026-03-01T12:05:00Z",
): ExecutionRecordSummary => ({
  executionId,
  mode: executionId === "e01" ? "initial" : "resume",
  createdAt: startedAt ?? "2026-03-01T11:59:00Z",
  startedAt,
  finishedAt,
  status,
  basedOnExecutionId: null,
  executor: {},
  environment: {},
  error: null,
});

export const run = (
  id: string,
  parameters: Record<string, unknown>,
  history: ExecutionRecordSummary[] = [attempt("e01", "succeeded")],
  extra: Partial<RunSummary> = {},
): RunSummary => ({
  id,
  name: id,
  title: Object.values(parameters).join(" · ") || id,
  path: `projects/p/experiments/e/runs/${id}`,
  status: (history.at(-1)?.status ?? "pending") as RunSummary["status"],
  summary: "",
  updatedAt: "2026-03-01T12:00:00Z",
  projectId: "p",
  experimentId: "e",
  definitionHash: `sha256:${id}`,
  experimentRevisionId: "rev-1",
  statusSummary: {
    total: history.length,
    active: 0,
    notStarted: history.length === 0,
    byStatus: {},
  },
  parameters,
  workflowSource: null,
  workflowSnapshot: null,
  startedAt: history[0]?.startedAt ?? null,
  finishedAt: history.at(-1)?.finishedAt ?? null,
  executionHistory: history,
  errorMessage: null,
  ...extra,
});

/** alpha ∈ {1, 2, 10} × mode ∈ {"a", "b"}, steps fixed at 100. */
export const grid = (): RunSummary[] =>
  [1, 2, 10].flatMap((alpha) =>
    ["a", "b"].map((mode) => run(`r-${alpha}-${mode}`, { alpha, mode, steps: 100 })),
  );
