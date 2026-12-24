import { describe, expect, it } from "@rstest/core";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import { findCharts, linesOfRead, runGroups } from "./metricGroups";
import {
  colorGroups,
  comparableRuns,
  narrowRuns,
  type ParameterRun,
  plotAxes,
  resultAxis,
  spreadAcrossGroups,
  sweepColor,
} from "./runParameters";
import { togglePin } from "./usePinnedMetrics";

const series = (key: string, ys: number[], task?: string): ScalarSeries => ({
  key,
  group: "",
  points: ys.map((y, step) => ({ step, wall: step, y })),
  latest: ys.at(-1) ?? 0,
  ...(task ? { task } : {}),
});

const attempt = (executionId: string, list: ScalarSeries[]) => ({
  executionId,
  series: linesOfRead("metrics", { series: list, order: list.map((item) => item.key) }),
});

describe("runGroups", () => {
  const melt = series("melt/pressure", [1, 2], "melt");
  const produce = (n: number) => series(`replica_${n}/pressure`, [n, n], "produce");

  it("reads the tasks a resumed attempt did not run from the attempt it continued", () => {
    const groups = runGroups([
      attempt("e02", [produce(1), produce(2)]),
      attempt("e01", [melt, produce(1), produce(2)]),
    ]);
    expect(groups.map((group) => [group.title, group.from])).toEqual([
      ["produce", null],
      ["melt", "e01"],
    ]);
    expect(groups[0]?.charts[0]?.panel.lines.map((line) => line.label)).toEqual([
      "replica_1",
      "replica_2",
    ]);
  });

  it("leaves out single values beside curves, and keeps them when they are all there is", () => {
    const summary = series("drift", [0.1], "check");
    const titles = (list: ScalarSeries[]) =>
      runGroups([attempt("e01", list)]).map((group) => group.title);
    expect(titles([melt, summary])).toEqual(["melt"]);
    expect(titles([summary])).toEqual(["check"]);
  });

  it("finds charts by task and by quantity", () => {
    const groups = runGroups([attempt("e01", [melt, series("melt/energy", [1, 2], "melt")])]);
    expect(findCharts(groups, "MELT")[0]?.charts).toHaveLength(2);
    expect(findCharts(groups, "press")[0]?.charts).toHaveLength(1);
    expect(findCharts(groups, "volume")).toEqual([]);
  });
});

describe("the parameters of a sweep", () => {
  const runs: ParameterRun[] = [
    [0.7, 1, 11],
    [0.8, 1, 12],
    [0.9, 2, 13],
    [0.9, 2, 14],
  ].map(([density, temperature, seed], index) => ({
    id: `r${index}`,
    parameters: { density, temperature, seed, engine: "molpy" },
  }));

  it("plots against the most varied number and never against a seed", () => {
    expect(plotAxes(runs)).toEqual({ x: "density", color: "temperature" });
    const repeats = runs.map((run, seed) => ({ id: run.id, parameters: { seed } }));
    expect(plotAxes(repeats)).toEqual({ x: null, color: null });
  });

  it("colours by the sweep itself when the other number only splits it in two", () => {
    expect(sweepColor(runs)).toBe("density");
    expect(resultAxis(runs, "density")).toBe("density");
    const grid = [1, 2, 3].flatMap((temperature) =>
      [1, 2, 3, 4].map((density) => ({
        id: `${temperature}-${density}`,
        parameters: { temperature, density },
      })),
    );
    expect(sweepColor(grid)).toBe("temperature");
    expect(resultAxis(grid, "temperature")).toBe("density");
    expect(resultAxis(grid, "density")).toBe("temperature");
  });

  it("never joins runs of another system in one line", () => {
    const at = (id: string, temperature: number, n: number, seed = 1) => ({
      id,
      parameters: { temperature, n, seed },
    });
    const sweep = [at("a", 1, 864), at("b", 2, 864), at("b2", 2, 864, 2), at("c", 3, 256)];
    expect(comparableRuns(sweep, "temperature").map((line) => line.runIds)).toEqual([
      ["a", "b", "b2"],
      ["c"],
    ]);
    // A parameter set anew at every point is swept along with x: still one line.
    const coupled = [at("a", 1, 10), at("b", 2, 20), at("c", 3, 30)];
    expect(comparableRuns(coupled, "temperature")).toHaveLength(1);
  });

  it("orders values as numbers and gives every group its own look", () => {
    const sizes = [200, 10, 100, 15, 25, 50, 20, 400];
    const bySize = sizes.map((n) => ({ id: `n${n}`, parameters: { n, name: `s${n}` } }));
    for (const key of ["n", "name"]) {
      const groups = colorGroups(bySize, key, "light");
      expect(groups.map((group) => group.runIds[0])).toEqual(
        [...sizes].sort((a, b) => a - b).map((n) => `n${n}`),
      );
      expect(new Set(groups.map((group) => `${group.color}/${group.dash}`)).size).toBe(8);
    }
  });

  it("narrows to values of a parameter; a run without it is not among them", () => {
    const narrowing = { parameter: "temperature", values: ["1"] };
    const some = narrowRuns([...runs, { id: "bare", parameters: {} }], narrowing);
    expect(some.map((run) => run.id)).toEqual(["r0", "r1"]);
    expect(narrowRuns(runs, null)).toHaveLength(4);
  });

  it("keeps every group when the runs outnumber the budget", () => {
    const group = (value: string, n: number) => ({
      runIds: Array.from({ length: n }, (_, i) => `${value}-${i}`),
    });
    const picked = spreadAcrossGroups([group("a", 3), group("b", 21), group("c", 3)], 10);
    expect(new Set(picked).size).toBe(10);
    expect(new Set(picked.map((id) => id[0]))).toEqual(new Set(["a", "b", "c"]));
    expect(spreadAcrossGroups([group("a", 2), group("b", 1)], 10)).toEqual(["a-0", "a-1", "b-0"]);
    expect(spreadAcrossGroups([], 10)).toEqual([]);
  });
});

describe("togglePin", () => {
  it("pins, unpins, and leaves the other saved views and panels alone", () => {
    const [created] = togglePin([], "produce/pressure");
    expect(created?.panels).toEqual([{ metric: "produce/pressure" }]);
    const saved = {
      name: "Scan",
      rowsBy: "system",
      panels: [{ metric: "loss", title: "Loss" }, { metric: "produce/pressure" }],
    };
    const other = { name: "Other", rowsBy: "n" };
    expect(togglePin([saved, other], "produce/pressure")).toEqual([
      { ...saved, panels: [{ metric: "loss", title: "Loss" }] },
      other,
    ]);
  });
});
