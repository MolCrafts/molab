import { describe, expect, it } from "@rstest/core";
import type { ExecutionRecordSummary } from "@/app/types";
import { resourceOptions, startingOptions, submittedJob } from "./jobOptions";

const attempt = (executor: Record<string, unknown>): ExecutionRecordSummary => ({
  executionId: "e01",
  mode: "initial",
  createdAt: "2026-03-01T14:02:00Z",
  startedAt: null,
  finishedAt: null,
  status: "failed",
  basedOnExecutionId: null,
  executor,
  environment: {},
  error: null,
});

const hpc = {
  name: "hpc",
  scratchRoot: "/scratch",
  isRemote: true,
  clusterId: "c",
  job: { time: "2h", partition: "cpu" },
};

describe("the options a job form starts from", () => {
  it("are what the attempt it continues from asked for on the same target", () => {
    const base = attempt({
      backend: "molq",
      target: "hpc",
      job: { time: "12h", account: "naiss" },
    });
    expect(startingOptions(hpc, base)).toEqual({
      ...resourceOptions({}),
      time: "12h",
      account: "naiss",
    });
  });

  it("are the target's defaults on another target, and for a first attempt", () => {
    const elsewhere = attempt({ backend: "molq", target: "other", job: { partition: "main" } });
    const defaults = { ...resourceOptions({}), time: "2h", partition: "cpu" };
    expect(startingOptions(hpc, elsewhere)).toEqual(defaults);
    expect(startingOptions(hpc, null)).toEqual(defaults);
  });
});

describe("the options a form sends", () => {
  it("clear what was emptied, so an inherited option does not come back", () => {
    const sent = resourceOptions({ time: " 12h ", partition: "", cpus: 4 });
    expect([sent.time, sent.partition, sent.cpus, sent.mem]).toEqual(["12h", null, 4, null]);
  });

  it("are all cleared where no scheduler grants them, and left alone until that is known", () => {
    const options = resourceOptions({ time: "1h" });
    expect(submittedJob(hpc, true, options)).toEqual({ job: options });
    expect(submittedJob(hpc, false, options)).toEqual({ job: resourceOptions({}) });
    expect(submittedJob(hpc, null, options)).toEqual({});
    expect(submittedJob({ ...hpc, clusterId: null }, false, options)).toEqual({});
  });
});
