/**
 * The molq plugin module: which files its run view claims, and what the view
 * reads off an attempt's record and its scheduler's answer.
 */

import { beforeEach, describe, expect, it } from "@rstest/core";

import type { ExecutionResponse } from "@/api/generated/models/ExecutionResponse";
import { applicableRunViews } from "@/app/renderers/run/useRunViews";
import { listRunViewContributions } from "@/lib/contribution-runtime";
import { createPluginAPI } from "@/plugins/api/create_api";
import { resetContributionRuntimeForTests } from "@/plugins/contribution-runtime";
import {
  askedFor,
  executorText,
  isMolqExecutor,
  jobFiles,
  jobId,
  jobTimes,
  SCHEDULER_FILES,
  secondsBetween,
  sortSchedulerFiles,
} from "@/plugins/molq/job";
import molqPlugin from "@/plugins/molq/plugin";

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

  it("takes its times from the scheduler, else from the record", () => {
    const scheduler = {
      state: "running",
      startedAt: "2026-03-01T14:04:00Z",
      estimatedStartAt: "2026-03-01T20:00:00Z",
    };
    expect(jobTimes(record({ finishedAt: null }), scheduler)).toEqual({
      submitted: "2026-03-01T14:02:00Z",
      expected: null,
      started: "2026-03-01T14:04:00Z",
      ended: null,
    });
    expect(jobTimes(record(), undefined).ended).toBe("2026-03-01T14:58:00Z");
  });

  it("is expected to start only while it waits", () => {
    const waiting = { state: "queued", estimatedStartAt: "2026-03-01T20:00:00Z" };
    const queued = record({ startedAt: null, finishedAt: null });
    expect(jobTimes(queued, waiting).expected).toBe("2026-03-01T20:00:00Z");
    expect(jobTimes(record({ startedAt: null }), waiting).expected).toBeNull();
  });

  it("measures between two known times only", () => {
    expect(secondsBetween("2026-03-01T14:05:00Z", "2026-03-01T14:58:00Z")).toBe(53 * 60);
    expect(secondsBetween("2026-03-01T14:05:00Z", null)).toBeNull();
    expect(secondsBetween("2026-03-01T14:05:00Z", "2026-03-01T14:00:00Z")).toBeNull();
  });

  it("says what it asked for", () => {
    expect(askedFor({ cpus: 1, mem: "8GB", gpus: 2, gpu_type: "A100" })).toBe(
      "1 CPU, 8GB, 2 A100 GPUs",
    );
    expect(askedFor({ time: "1h" })).toBeNull();
    expect(askedFor(null)).toBeNull();
  });
});
