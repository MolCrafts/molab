import { describe, expect, it } from "@rstest/core";
import type { MetricReaderRow } from "@/api/projects";
import {
  addCommand,
  feedsText,
  filesText,
  nameFromFile,
  readerName,
  readerTag,
  shortPath,
  takenPatterns,
  testSummary,
  unreadableText,
} from "./readersModel";

const MLP: MetricReaderRow = {
  name: "mlp_jsonl",
  kind: "builtin",
  source: "molpy.io.mlp_jsonl:MlpJsonlMetricReader",
  format: "mlp_jsonl",
  patterns: ["**/*.mlp.jsonl"],
  matched: 24,
};
const EDR: MetricReaderRow = {
  name: "gromacs_edr",
  kind: "builtin",
  source: "molpy.io.gromacs:EdrMetricReader",
  patterns: ["**/*.edr"],
  matched: 0,
};
const MD_LOG: MetricReaderRow = {
  name: "md_log",
  kind: "project",
  source: "work/readers/md_log.py:MdLog",
  patterns: ["**/run.log"],
  matched: 61,
  sniffFailed: 42,
};

describe("readers", () => {
  it("names and tags whose reader it is", () => {
    expect([readerName(MLP), readerTag(MLP)]).toEqual(["molab metrics", "Built-in"]);
    expect([readerName(EDR), readerTag(EDR)]).toEqual(["gromacs_edr", "molpy"]);
    expect(readerTag(MD_LOG)).toBe("Project");
  });

  it("counts files plainly, unreadable only when some are", () => {
    expect(filesText(0)).toBe("0 files");
    expect(filesText(1)).toBe("1 file");
    expect(unreadableText(42)).toBe("42 unreadable");
    expect(unreadableText(0)).toBe("");
  });

  it("says what a reader feeds from its test series", () => {
    expect(feedsText(MLP, null)).toBe("Feeds series a workflow records with ctx.metrics");
    expect(feedsText(MD_LOG, null)).toBe("");
    const test = { name: "md_log", series: ["temperature", "density", "energy", "time"] };
    expect(feedsText(MD_LOG, test as never)).toBe("Feeds temperature, density and 2 more series");
    expect(feedsText(MD_LOG, { name: "acle", series: ["eval/F_RMSE"] } as never)).toBe(
      "Feeds eval/F_RMSE",
    );
  });

  it("summarises a dry run", () => {
    expect(testSummary({ name: "md_log", matched: 61, read: 19 } as never)).toBe(
      "19 of 61 files read.",
    );
    expect(testSummary({ name: "x", matched: 0 } as never)).toBe(
      "No file matches its patterns yet.",
    );
  });

  it("spells the terminal command and the name a file suggests", () => {
    expect(nameFromFile("work/readers/md_log.py")).toBe("md_log");
    expect(
      addCommand({ file: "", cls: "", name: "", patterns: [], project: "distil-mace-les" }),
    ).toBe(
      "molab project readers add work/readers/my_reader.py:MyReader --name my_reader --pattern '**/*.log' -p distil-mace-les",
    );
  });

  it("flags a pattern another reader already reads", () => {
    expect(takenPatterns([MLP, MD_LOG], ["**/run.log", "**/*.out"])).toEqual([
      { pattern: "**/run.log", reader: "md_log" },
    ]);
  });

  it("folds a run's parameter directory in an example path", () => {
    expect(
      shortPath(
        "projects/distil-mace-les/experiments/peo-gen0/runs/job=1_kind=x/executions/e01/run.log",
      ),
    ).toBe("peo-gen0/runs/…/executions/e01/run.log");
  });
});
