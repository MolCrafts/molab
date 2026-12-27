import { describe, expect, it } from "@rstest/core";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import { attempt, grid, run } from "./__fixtures__/runs";
import { meanValue, metricColumns } from "./metricColumns";
import { runFacts } from "./runFacts";
import type { RunSeries } from "./runSeriesModel";
import { compareRows, defaultGroup, groupRuns, runColumns, runNames } from "./runsTableModel";

const NOW = Date.parse("2026-03-01T13:00:00Z");

const series = (key: string, ys: number[]): ScalarSeries => ({
  key,
  group: "",
  points: ys.map((y, step) => ({ step, wall: step, y })),
  latest: ys.at(-1) ?? 0,
});
const read = (id: string, ...own: ScalarSeries[]): RunSeries => ({
  id,
  label: id,
  color: "",
  series: own,
});

describe("metricColumns", () => {
  it("takes a metric with a curve in any run for a curve, and shortens lone result names", () => {
    const columns = metricColumns([
      read("a", series("nve/pressure", [1]), series("result/diffusion", [0.1])),
      read("b", series("nve/pressure", [1, 2]), series("result/pressure", [3])),
    ]);
    expect(columns).toEqual([
      { key: "nve/pressure", title: "Nve pressure", result: false },
      { key: "result/diffusion", title: "Diffusion", result: true },
      { key: "result/pressure", title: "Pressure", result: true },
    ]);
  });

  it("averages only the runs that recorded the metric", () => {
    const runs = new Map([
      ["a", read("a", series("d", [1, 2]))],
      ["b", read("b", series("d", [4]))],
      ["c", read("c")],
    ]);
    expect(meanValue(["a", "b", "c", "unread"], runs, "d")).toBe(3);
    expect(meanValue(["c"], runs, "d")).toBeNull();
  });
});

describe("groups of runs", () => {
  const facts = grid().map((entry) => runFacts(entry, NOW));

  it("follows the values' order, keeps the rows' order, and files unset runs last", () => {
    const unset = runFacts(run("u", { mode: "a" }), NOW);
    const groups = groupRuns([unset, ...[...facts].reverse()], "alpha");
    expect(groups.map((group) => [group.title, group.facts.map((fact) => fact.id)])).toEqual([
      ["alpha 1", ["r-1-b", "r-1-a"]],
      ["alpha 2", ["r-2-b", "r-2-a"]],
      ["alpha 10", ["r-10-b", "r-10-a"]],
      ["alpha not set", ["u"]],
    ]);
  });

  it("names a run by what sets it apart within its group", () => {
    expect(runNames(grid(), facts, "mode").get("r-10-a")).toBe("alpha 10");
  });

  it("groups many runs by the parameter with the fewest values, few runs not at all", () => {
    const many = Array.from({ length: 24 }, (_, index) =>
      runFacts(run(`r${index}`, { alpha: index % 8, beta: index % 3, seed: index }), NOW),
    );
    expect(defaultGroup(many)).toBe("beta");
    expect(defaultGroup(facts)).toBeNull();
  });

  it("gives a range only when every run of the group was read", () => {
    const [first, second] = facts;
    if (!first || !second) throw new Error("the grid has runs");
    const runs = [
      read(first.id, series("result/d", [0.5])),
      read(second.id, series("result/d", [0.25])),
    ];
    const byId = new Map(runs.map((entry) => [entry.id, entry]));
    const column = (ids: string[]) =>
      runColumns(facts, metricColumns(runs), byId, new Set(ids)).find(
        ({ id }) => id === "metric:result/d",
      );
    expect(column([first.id, second.id])?.summary?.([first, second])).toBe("0.25 – 0.5");
    expect(column([first.id])?.summary?.([first, second])).toBe("");
  });
});

describe("compareRows", () => {
  it("lists the parameters and results that differ, a missing one included", () => {
    const pair = [
      run("a", { alpha: 1, steps: 100 }, [
        attempt("e01", "succeeded", "2026-03-01T12:00:00Z", "2026-03-01T12:05:00Z"),
      ]),
      run("b", { alpha: 1, steps: 100, beta: 3 }, [
        attempt("e01", "failed", "2026-03-01T12:00:00Z", "2026-03-01T12:01:00Z"),
      ]),
    ].map((entry) => runFacts(entry, NOW));
    const columns = runColumns(pair, [], new Map(), new Set());
    expect(compareRows(pair, columns)).toEqual({
      parameters: [{ label: "beta", values: ["", "3"] }],
      results: [{ label: "Duration", values: ["5 m", "1 m"] }],
    });
  });
});
