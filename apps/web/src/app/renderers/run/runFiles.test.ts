import { describe, expect, it } from "@rstest/core";
import { fileRank, preferredLog, sortFiles } from "./RunFiles";

describe("run files", () => {
  const files = [
    "execution.json",
    "run.log",
    "metrics.mlp.jsonl",
    "stdout.log",
    "out/model.pt",
  ].map((relPath) => ({ relPath }));

  it("list the run's own output first and molab's records last", () => {
    expect(sortFiles(files).map((file) => file.relPath)).toEqual([
      "stdout.log",
      "metrics.mlp.jsonl",
      "out/model.pt",
      "run.log",
      "execution.json",
    ]);
    expect(fileRank("jobs/6852861.err")).toBe(1);
  });

  it("open an attempt on its stdout, else molab's run log", () => {
    expect(preferredLog(files)).toBe("stdout.log");
    expect(preferredLog([{ relPath: "execution.json" }, { relPath: "run.log" }])).toBe("run.log");
    expect(preferredLog([])).toBeNull();
  });
});
