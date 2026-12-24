import { describe, expect, it } from "@rstest/core";
import { metricAddresses, metricId } from "./metric-address";

const address = (key: string, task?: string) => metricAddresses([{ key, task }])[0];

describe("metricAddresses", () => {
  it("groups by task and takes repeating prefixes as lines", () => {
    const read = metricAddresses([
      { key: "replica_1/pressure", task: "produce" },
      { key: "replica_2/pressure", task: "produce" },
      { key: "melt/pressure", task: "melt" },
    ]);
    expect(read).toEqual([
      { group: "produce", quantity: "pressure", line: "replica_1" },
      { group: "produce", quantity: "pressure", line: "replica_2" },
      { group: "melt", quantity: "pressure", line: null },
    ]);
  });

  it("does not overlay prefixes that measure different things", () => {
    const read = metricAddresses([
      { key: "loss/total", task: "fit" },
      { key: "loss/force", task: "fit" },
      { key: "energy/total", task: "fit" },
    ]);
    expect(read.map(({ quantity, line }) => [quantity, line])).toEqual([
      ["loss/total", null],
      ["loss/force", null],
      ["energy/total", null],
    ]);
  });

  it("reads a split as a line with or without a task, even a task of its name", () => {
    expect(address("eval/F_RMSE")).toEqual({ group: "", quantity: "F_RMSE", line: "eval" });
    expect(address("train/loss", "train")).toEqual({
      group: "train",
      quantity: "loss",
      line: "train",
    });
  });

  it("groups by prefix when no task is named", () => {
    expect(address("melt/pressure")).toEqual({ group: "melt", quantity: "pressure", line: null });
    expect(metricId({ group: "", quantity: "loss" })).toBe("loss");
  });
});
