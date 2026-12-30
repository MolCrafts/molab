/**
 * Behavioral tests for the PUT workflow-document mock — the
 * CreateWorkflowDialog empty-IR seed path (ui-creation-entries).
 *
 * Resolves requests against the handler list via msw's getResponse();
 * the mock db is module-level state, so each test seeds its own experiment.
 */

import { describe, expect, it } from "@rstest/core";
import { getResponse } from "msw";
import type { ExperimentResponse } from "../../../src/api/generated/models/ExperimentResponse";

import { getExperiment, setExperiment } from "../../db";
import { experimentHandlers } from "../experiments";

// msw resolves the handlers' relative paths against location, which the
// node test env lacks — pin it before any matching happens.
Reflect.set(globalThis, "location", new URL("http://localhost/"));

const EMPTY_IR = { task_configs: [], links: [] };

const seedExperiment = (id: string, projectId: string): ExperimentResponse => {
  const experiment: ExperimentResponse = {
    id,
    projectId,
    path: `projects/${projectId}/experiments/${id}`,
    name: id,
    description: "",
    workflow: null,
    workflowKind: "document",
    gitCommit: null,
    parameterSpace: {},
    runCount: 0,
    runs: [],
    created: new Date().toISOString(),
    ref: `molab:experiment/${id}`,
  };
  setExperiment(experiment);
  return experiment;
};

const putRequest = (projectId: string, experimentId: string): Request =>
  new Request(`http://localhost/api/projects/${projectId}/experiments/${experimentId}/workflow`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document: EMPTY_IR }),
  });

describe("PUT /api/projects/:projectId/experiments/:experimentId/workflow mock", () => {
  it("returns the WorkflowDocumentResponse shape and persists the document on the experiment", async () => {
    seedExperiment("wf-seed-exp", "proj-wf");
    const response = await getResponse(experimentHandlers, putRequest("proj-wf", "wf-seed-exp"));
    expect(response?.status).toBe(200);
    expect(await response?.json()).toEqual({
      project_id: "proj-wf",
      experiment_id: "wf-seed-exp",
      document: EMPTY_IR,
    });
    expect(JSON.parse(getExperiment("wf-seed-exp")?.workflow ?? "null")).toEqual(EMPTY_IR);
  });

  it("404s an unknown experiment", async () => {
    const response = await getResponse(experimentHandlers, putRequest("proj-wf", "wf-ghost"));
    expect(response?.status).toBe(404);
  });
});
