/**
 * Tests for the molq plugin module — its registrations (the run view by
 * scheduler files, the execution columns and detail) and what the run view
 * reads off an attempt's record.
 */

import { beforeEach, describe, expect, it } from "@rstest/core";

import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import {
  listExecutionColumns,
  listExecutionDetails,
  registerExecutionColumn,
  registerExecutionDetail,
} from "@/app/registry";
import { applicableRunViews } from "@/app/renderers/run/useRunViews";
import { listRunViewContributions } from "@/lib/contribution-runtime";
import { createPluginAPI } from "@/plugins/api/create_api";
import { resetContributionRuntimeForTests } from "@/plugins/contribution-runtime";
import {
  executorText,
  isMolqExecutor,
  jobFiles,
  jobId,
  jobSeconds,
  SCHEDULER_FILES,
  sortSchedulerFiles,
  waitedSeconds,
} from "@/plugins/molq/job";
import molqPlugin from "@/plugins/molq/plugin";
import type { ExecutionColumnContribution, ExecutionDetailContribution } from "@/plugins/types";

beforeEach(() => {
  resetContributionRuntimeForTests();
});

const file = (relPath: string, size = 10) => ({
  name: relPath.split("/").pop() ?? relPath,
  relPath,
  type: "file",
  size,
});

const record = (overrides: Partial<ExecutionResponse> = {}): ExecutionResponse => ({
  id: "e01",
  runId: "run-001",
  mode: "initial",
  status: "succeeded",
  createdAt: "2026-03-01T14:02:00Z",
  startedAt: "2026-03-01T14:05:00Z",
  finishedAt: "2026-03-01T14:58:00Z",
  executor: {
    backend: "molq",
    scheduler: "slurm",
    cluster_name: "hpc-slurm",
    scheduler_job_id: "421337",
    target: "hpc-slurm",
  },
  ...overrides,
});

describe("molq run view registration", () => {
  it("registers its run view matched by scheduler files", async () => {
    const { api } = createPluginAPI("molq");
    await molqPlugin.activate(api);
    const view = listRunViewContributions().find((item) => item.id === "molq");
    expect(view?.files).toBe(SCHEDULER_FILES);
  });

  it("claims the scheduler files of an attempt, molq's own and the flat copies", () => {
    const view = { id: "molq", label: "Molq", files: SCHEDULER_FILES, Component: () => null };
    const molq = applicableRunViews(
      [view],
      [
        file("jobs/train.sh"),
        file("jobs/train.out"),
        file("jobs/train.err"),
        file("jobs/.molq/jobs/304f/stdout"),
        file("jobs/.molq/jobs/304f/stderr"),
        file("jobs/.molq/jobs/304f/launch"),
        file("jobs/.molq/jobs/304f/exit"),
        file("jobs/sub/train.err"),
        file("jobs/train.log"),
        file("run.log"),
        file("out/a.out"),
      ],
    );
    expect(molq.map((v) => v.files.map((f) => f.relPath))).toEqual([
      [
        "jobs/train.sh",
        "jobs/train.out",
        "jobs/train.err",
        "jobs/.molq/jobs/304f/stdout",
        "jobs/.molq/jobs/304f/stderr",
        "jobs/.molq/jobs/304f/launch",
      ],
    ]);
    expect(applicableRunViews([view], [file("run.log"), file("out/train.sh")])).toEqual([]);
  });

  it("orders a job's script, stdout and stderr together", () => {
    const sorted = sortSchedulerFiles([
      file("jobs/train.err"),
      file("jobs/eval.out"),
      file("jobs/train.sh"),
      file("jobs/train.out"),
      file("jobs/eval.sh"),
    ]);
    expect(sorted.map((f) => f.relPath)).toEqual([
      "jobs/eval.sh",
      "jobs/eval.out",
      "jobs/train.sh",
      "jobs/train.out",
      "jobs/train.err",
    ]);
  });

  it("reads the recorded job's files, else the last job's", () => {
    const files = ["a1", "b2"].flatMap((job) =>
      ["stderr", "stdout", "launch"].map((name) => file(`jobs/.molq/jobs/${job}/${name}`)),
    );
    const of = (job: string) => ({
      launch: `jobs/.molq/jobs/${job}/launch`,
      output: `jobs/.molq/jobs/${job}/stdout`,
      errors: `jobs/.molq/jobs/${job}/stderr`,
    });
    expect(jobFiles(files, "a1")).toEqual(of("a1"));
    expect(jobFiles(files, undefined)).toEqual(of("b2"));
    expect(jobFiles([], "a1")).toEqual({});
  });
});

describe("the job, from the execution record", () => {
  it("is named by the scheduler's id, else molq's own", () => {
    const executor = executorText(record());
    expect(isMolqExecutor(executor)).toBe(true);
    expect(jobId(executor)).toBe("421337");
    expect(jobId({ backend: "molq", job_id: "a1b2" })).toBe("a1b2");
    expect(isMolqExecutor(executorText(record({ executor: { backend: "local" } })))).toBe(false);
  });

  it("waited from submission to start", () => {
    expect(waitedSeconds(record())).toBe(3 * 60);
    expect(waitedSeconds(record({ startedAt: null }))).toBeNull();
  });

  it("times the job from started to ended only", () => {
    expect(jobSeconds(record())).toBe(53 * 60);
    expect(jobSeconds(record({ finishedAt: null }))).toBeNull();
    expect(jobSeconds(undefined)).toBeNull();
  });
});

describe("execution column registry", () => {
  const Cell = (() => null) as ExecutionColumnContribution["Cell"];

  it("filters by backend so molq columns only appear for molq executions", () => {
    registerExecutionColumn({
      id: "molq:column:cluster",
      backend: "molq",
      columnId: "cluster",
      header: "Cluster",
      Cell,
    });

    expect(listExecutionColumns("molq").map((c) => c.columnId)).toEqual(["cluster"]);
    expect(listExecutionColumns("local")).toEqual([]);
    expect(listExecutionColumns(null)).toEqual([]);
  });

  it("dedupes by id and orders by priority desc", () => {
    registerExecutionColumn({
      id: "a",
      backend: "molq",
      columnId: "scheduler-job",
      header: "Job",
      priority: 10,
      Cell,
    });
    registerExecutionColumn({
      id: "a",
      backend: "molq",
      columnId: "scheduler-job",
      header: "Duplicate (skipped)",
      priority: 999,
      Cell,
    });
    registerExecutionColumn({
      id: "b",
      backend: "molq",
      columnId: "cluster",
      header: "Cluster",
      priority: 100,
      Cell,
    });

    const cols = listExecutionColumns("molq");
    expect(cols.map((c) => c.id)).toEqual(["b", "a"]);
  });
});

describe("execution detail registry", () => {
  it("returns backend-scoped detail contributions", () => {
    const Component = (() => null) as ExecutionDetailContribution["Component"];
    registerExecutionDetail({
      id: "molq:detail:submission",
      backend: "molq",
      title: "Molq submission",
      Component,
    });

    expect(listExecutionDetails("molq")).toHaveLength(1);
    expect(listExecutionDetails("local")).toHaveLength(0);
  });
});
