import { describe, expect, it } from "@rstest/core";
import { fileBranches, preferredLog, taskOf } from "./filesModel";

const files = [
  "execution.json",
  "jobs/421337.out",
  "metrics.mlp.jsonl",
  "out/fit/msd.csv",
  "out/fit/logs/fit.log",
  "out/notes.txt",
  "run.log",
  "stdout.log",
].map((relPath) => ({ relPath }));

const paths = (branch: ReturnType<typeof fileBranches>[number] | undefined) => ({
  folders: branch?.folders.map(({ name, files }) => [name, files.map((file) => file.relPath)]),
  files: branch?.files.map((file) => file.relPath),
});

describe("run files", () => {
  it("are outputs by task, then logs and metrics, then records", () => {
    const [outputs, logs, records] = fileBranches(files);
    expect(paths(outputs)).toEqual({
      folders: [
        ["fit", ["out/fit/msd.csv"]],
        ["fit/logs", ["out/fit/logs/fit.log"]],
      ],
      files: ["out/notes.txt"],
    });
    expect(paths(logs)).toEqual({
      folders: [],
      files: ["metrics.mlp.jsonl", "run.log", "stdout.log"],
    });
    expect(paths(records)).toEqual({
      folders: [["jobs", ["jobs/421337.out"]]],
      files: ["execution.json"],
    });
  });

  it("keep every branch when a filter leaves it empty", () => {
    const branches = fileBranches(files, "MSD");
    expect(branches.map((branch) => branch.key)).toEqual(["outputs", "logs", "records"]);
    expect(branches.flatMap((branch) => branch.folders).map((folder) => folder.name)).toEqual([
      "fit",
    ]);
  });

  it("name the task that wrote an output", () => {
    expect(taskOf("out/fit/msd.csv")).toBe("fit");
    expect(taskOf("out/notes.txt")).toBeNull();
    expect(taskOf("run.log")).toBeNull();
  });

  it("open an attempt on its stdout, else molab's run log", () => {
    expect(preferredLog(files)).toBe("stdout.log");
    expect(preferredLog([{ relPath: "execution.json" }, { relPath: "run.log" }])).toBe("run.log");
    expect(preferredLog([])).toBeNull();
  });
});
