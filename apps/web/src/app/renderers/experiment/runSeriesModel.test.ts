import { describe, expect, it } from "@rstest/core";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import { attempt, run } from "./__fixtures__/runs";
import { type RunSeries, seriesAttemptOf, seriesKeys, seriesRows } from "./runSeriesModel";

const series = (key: string, ys: number[]): ScalarSeries => ({
  key,
  group: "",
  points: ys.map((y, index) => ({ step: index * 10, wall: index, y })),
  latest: ys.at(-1) ?? 0,
});

const runs: RunSeries[] = [
  { id: "a", label: "1", color: "red", series: [series("temp", [1, 2]), series("final", [9])] },
  { id: "b", label: "2", color: "blue", series: [series("temp", [3, 4]), series("press", [5, 6])] },
];

describe("seriesAttemptOf", () => {
  it("reads the latest attempt that succeeded, else the latest", () => {
    expect(
      seriesAttemptOf(run("a", {}, [attempt("e01", "succeeded"), attempt("e02", "failed")])),
    ).toBe("e01");
    expect(
      seriesAttemptOf(run("b", {}, [attempt("e01", "failed"), attempt("e02", "running")])),
    ).toBe("e02");
    expect(seriesAttemptOf(run("c", {}, []))).toBeNull();
  });
});

describe("seriesKeys", () => {
  it("lists the curves most runs share first and leaves out single points", () => {
    expect(seriesKeys(runs)).toEqual([
      { key: "temp", runs: 2 },
      { key: "press", runs: 1 },
    ]);
  });
});

describe("seriesRows", () => {
  it("draws one line per run that logged the series, in the run's colour", () => {
    const rows = seriesRows(runs, "temp");
    expect(rows.map((row) => [row.key, row.x, row.y, row.color])).toEqual([
      ["a", 0, 1, "red"],
      ["a", 10, 2, "red"],
      ["b", 0, 3, "blue"],
      ["b", 10, 4, "blue"],
    ]);
    expect(seriesRows(runs, "press").every((row) => row.key === "b")).toBe(true);
  });
});
