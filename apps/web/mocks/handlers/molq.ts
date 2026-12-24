/** The scheduler job behind a mock attempt, read off the attempt's own record. */

import { HttpResponse, http } from "msw";
import type { ExecutionJobResponse } from "../../src/api/generated/models/ExecutionJobResponse";
import type { ExecutionResponse } from "../../src/api/generated/models/ExecutionResponse";
import { getRun } from "../db";
import { workspaceRoute } from "./workspaceRoute";

const jobOf = (execution: ExecutionResponse): ExecutionJobResponse => ({
  state: execution.status,
  reason: execution.status === "queued" ? "Priority" : null,
  failureReason: execution.status === "failed" ? "out_of_memory" : null,
  exitCode: execution.status === "succeeded" ? 0 : execution.status === "failed" ? 1 : null,
  submittedAt: execution.createdAt,
  startedAt: execution.startedAt ?? null,
  endedAt: execution.finishedAt ?? null,
  partition: "gpu",
  account: "lab-2026",
});

export const molqHandlers = [
  http.get(
    workspaceRoute(
      "/api/projects/:projectId/experiments/:experimentId/runs/:runId/executions/:executionId/job",
    ),
    ({ params }) => {
      const execution = getRun(String(params.runId))?.executions?.find(
        ({ id }) => id === params.executionId,
      );
      return execution?.executor?.backend === "molq"
        ? HttpResponse.json(jobOf(execution))
        : HttpResponse.json({ detail: "no scheduler ran this attempt" }, { status: 404 });
    },
  ),
];
