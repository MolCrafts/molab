import { describe, expect, it } from "@rstest/core";
import type { StatusKey } from "@/app/status/vocabulary";
import {
  alwaysSetWith,
  closestRuns,
  type ParameterRun,
  parameterGroups,
  parameterKeys,
} from "./experimentParamsModel";

const run = (
  id: string,
  parameters: Record<string, unknown>,
  status: StatusKey = "succeeded",
): ParameterRun => ({ id, parameters, status });

// Sparse on purpose: the barostat keys are set on two of the six runs.
const RUNS = [
  run("a", { "potential.cutoff": 2.5, "potential.tail": true, seed: 10 }),
  run("b", { "potential.cutoff": 3, "potential.tail": true, seed: 9 }),
  run("c", { "potential.cutoff": 3, "potential.tail": true, seed: 9 }, "failed"),
  run("d", { "potential.cutoff": 3, "potential.tail": true, seed: 9, note: "x" }),
  run("e", { "potential.cutoff": 3, seed: 9, "barostat.pressure": 5, "barostat.tau": 1 }, "failed"),
  run("f", { "potential.cutoff": 3, seed: 9, "barostat.pressure": 1, "barostat.tau": 1 }),
];
const KEYS = parameterKeys(RUNS);
const key = (name: string) => KEYS.find((entry) => entry.key === name);

describe("parameterKeys", () => {
  it("counts only the runs that set a key, and tells what varies", () => {
    expect(KEYS.map((entry) => [entry.key, entry.runs.length, entry.spread])).toEqual([
      ["barostat.pressure", 2, "varies"],
      ["barostat.tau", 2, "same"],
      ["note", 1, "one"],
      ["potential.cutoff", 6, "varies"],
      ["potential.tail", 4, "same"],
      ["seed", 6, "varies"],
    ]);
  });

  it("orders numbers as numbers and marks a value only when all its runs failed", () => {
    expect(key("seed")?.values.map((value) => [value.text, value.failed])).toEqual([
      ["9", false],
      ["10", false],
    ]);
    expect(key("barostat.pressure")?.values.map((value) => [value.text, value.failed])).toEqual([
      ["1", false],
      ["5", true],
    ]);
  });

  it("keeps close values and values of another type apart", () => {
    const [entry] = parameterKeys([
      run("a", { x: 0.12345 }),
      run("b", { x: 0.12346 }),
      run("c", { x: "1" }),
      run("d", { x: 1 }),
      run("e", { x: null }),
    ]);
    expect(entry?.values).toHaveLength(4);
    expect(entry?.runs).toHaveLength(4);
  });
});

describe("parameterGroups", () => {
  it("puts the group with a failing value first and counts its runs once", () => {
    const groups = parameterGroups(KEYS, "failing");
    expect(groups.map((group) => [group.head, group.runCount])).toEqual([
      ["barostat", 2],
      ["potential", 6],
      ["seed", 6],
      ["note", 1],
    ]);
    expect(groups[0]?.keys.map((entry) => entry.tail)).toEqual(["pressure", "tau"]);
  });

  it("sorts by name when asked", () => {
    expect(parameterGroups(KEYS, "name").map((group) => group.head)).toEqual([
      "barostat",
      "note",
      "potential",
      "seed",
    ]);
  });
});

describe("alwaysSetWith", () => {
  it("names the sparse keys set on every run of a key", () => {
    const pressure = key("barostat.pressure");
    expect(
      pressure && alwaysSetWith(pressure, KEYS, RUNS.length).map((entry) => entry.key),
    ).toEqual(["barostat.tau"]);
  });
});

describe("closestRuns", () => {
  it("orders by differing keys, a key set on one side counting, success first among equals", () => {
    const self = run("self", { a: 1, b: 2, job: "7" });
    const close = closestRuns(
      self,
      [
        run("far", { a: 2, b: 3 }),
        run("failed", { a: 1, b: 3, job: "8" }, "failed"),
        run("extra", { a: 1, b: 2, c: 1, job: "9" }),
        self,
      ],
      2,
    );
    expect(close.map(({ run: { id }, differs }) => [id, differs])).toEqual([
      ["extra", ["c"]],
      ["failed", ["b"]],
    ]);
  });
});
