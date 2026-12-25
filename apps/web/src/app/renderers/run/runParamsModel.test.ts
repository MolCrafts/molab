import { describe, expect, it } from "@rstest/core";
import { parameterTable } from "./runParamsModel";

// The train-monitor runs of distil-mace-les peo-gen0.
const monitor = (id: string, system: string, minStep: number, window: number, job: string) => ({
  id,
  title: id,
  status: "succeeded",
  parameters: { kind: "train-monitor", system, min_step: minStep, window, tol: 0.1, job },
});

describe("parameter table", () => {
  const self = {
    ...monitor("r6852861", "peo_dp25_n4", 500000, 250000, "6852861"),
    name: "r6852861",
  };
  const siblings = [
    monitor("r6843334", "peo_dp25_n4", 500000, 250000, "6843334"),
    monitor("r6843335", "peo_dp25_n25", 100000, 50000, "6843335"),
    monitor("r6843339", "peo_dp5_n4", 2000000, 1000000, "6843339"),
    // Another kind takes other values; they say nothing about this sweep.
    {
      id: "md",
      title: "md",
      status: "succeeded",
      parameters: { kind: "teacher-md", system: "peo_dp5_n4_x" },
    },
  ];
  const table = parameterTable(self, siblings, {
    tol: { description: "stop when eval F RMSE drops less than 10 % over the window" },
    job: { description: "Slurm training job being watched" },
  });

  it("reads kind first and the job id last, with what varies across the same kind", () => {
    expect(table.rows.map((row) => [row.key, row.value, row.varies])).toEqual([
      ["kind", "train-monitor", false],
      ["system", "peo_dp25_n4", true],
      ["min_step", "500\u2009000", true],
      ["window", "250\u2009000", true],
      ["tol", "0.1", false],
      ["job", "6852861", false],
    ]);
    expect(table.rows.find((row) => row.key === "min_step")?.values).toEqual([
      "100\u2009000",
      "500\u2009000",
      "2\u2009000\u2009000",
    ]);
    expect(table.rows.find((row) => row.key === "system")?.values).toEqual([
      "peo_dp5_n4",
      "peo_dp25_n4",
      "peo_dp25_n25",
    ]);
  });

  it("names the nearest sibling and what differs from it", () => {
    expect(table.baseline?.id).toBe("r6843334");
    expect(table.differs).toEqual(["the job id"]);
  });

  it("carries the experiment's definitions and marks the job id as an identifier", () => {
    const job = table.rows.find((row) => row.key === "job");
    expect([job?.identifier, job?.description]).toEqual([true, "Slurm training job being watched"]);
  });
});
