import { describe, expect, it } from "@rstest/core";
import { colorGroups } from "@/app/renderers/metrics/runParameters";
import type { RunSummary } from "@/app/types";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import { attempt, run } from "./__fixtures__/runs";
import { checkCompareSelection, comparedRunIds, compareInMetricsPath } from "./compareInMetrics";
import { defaultColorBy, defaultKind, experimentGroups, panelKeys } from "./experimentMetricsModel";
import { factsOf } from "./runFacts";
import type { RunSeries } from "./runSeriesModel";

const NOW = Date.parse("2026-12-18T12:00:00Z");

const monitor = (job: string, system: string, status: string, extra: Partial<RunSummary> = {}) =>
  run(
    `m-${job}`,
    { job, kind: "train-monitor", system, min_step: 1000000, tol: 0.1 },
    [attempt("e01", status, "2026-12-17T08:00:00Z", "2026-12-17T10:00:00Z")],
    extra,
  );

const series = (key: string, steps: number[], ys: number[]): ScalarSeries => ({
  key,
  group: "",
  points: steps.map((step, index) => ({ step, wall: index, y: ys[index] ?? 0 })),
  latest: ys.at(-1) ?? 0,
});

describe("compareInMetrics", () => {
  it("puts the compared runs in the experiment's Metrics URL and reads them back", () => {
    const path = compareInMetricsPath({ projectId: "p", experimentId: "e" }, ["a", "b", "a"]);
    expect(path).toBe("/projects/p/experiments/e/metrics?compare=a%2Cb");
    expect(comparedRunIds(new URLSearchParams(path.split("?")[1]))).toEqual(["a", "b"]);
    expect(compareInMetricsPath({ projectId: "p", experimentId: "e" }, [])).toBe(
      "/projects/p/experiments/e/metrics",
    );
  });

  it("needs two runs of one experiment, and names both experiments when not", () => {
    const a = monitor("6852172", "peo_dp5_n4", "succeeded");
    const b = monitor("6852861", "peo_dp25_n4", "succeeded");
    const c = { ...monitor("6761217", "gen0", "succeeded"), experimentId: "g" };
    expect(checkCompareSelection([a], () => "")).toEqual({
      ok: false,
      reason: "Tick at least two runs to compare them.",
    });
    expect(checkCompareSelection([a, b], () => "")).toMatchObject({
      ok: true,
      ref: { projectId: "p", experimentId: "e" },
      runIds: ["m-6852172", "m-6852861"],
    });
    const refused = checkCompareSelection([a, c], (id) => (id === "e" ? "peo-gen0" : "gen0"));
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.reason).toMatch(
      /^Compare overlays runs in one experiment's Metrics\. The selection spans peo-gen0 \(.*6852172\) and gen0 \(.*6761217\)\. Keep runs from one experiment\.$/,
    );
  });
});

describe("experimentMetricsModel", () => {
  const facts = factsOf(
    [
      monitor("1", "peo_dp5_n4", "succeeded"),
      monitor("2", "peo_dp25_n4", "succeeded"),
      run("t", { job: "9", kind: "test-eval" }),
    ],
    NOW,
  );

  it("draws eval metrics first and drops the train curve an eval one shadows", () => {
    const runs: RunSeries[] = [
      {
        id: "a",
        label: "a",
        color: "",
        series: [
          series("train/loss", [0, 10], [2, 1]),
          series("train/f_rmse", [0, 10], [3, 2]),
          series("eval/f_rmse", [0, 10], [4, 3]),
          series("eval/f_rmse_sd", [0, 10], [0.1, 0.1]),
          series("final", [10], [1]),
        ],
      },
    ];
    expect(panelKeys(runs)).toEqual(["eval/f_rmse", "train/loss"]);
  });

  it("colours by the parameter that varies and narrows to the commonest kind", () => {
    expect(defaultColorBy(facts.slice(0, 2))).toBe("system");
    expect(defaultKind(facts)).toBe("train-monitor");
    expect(defaultKind(facts.slice(0, 2))).toBeNull();
  });
});

describe("experimentGroups", () => {
  const sweep = [
    { id: "a", parameters: { density: 0.8, temperature: 1, seed: 1 } },
    { id: "b", parameters: { density: 0.8, temperature: 1, seed: 2 } },
    { id: "c", parameters: { density: 0.9, temperature: 1, seed: 1 } },
    { id: "d", parameters: { density: 0.8, temperature: 2, seed: 1 } },
  ];
  const read = (id: string, list: ScalarSeries[]): RunSeries => ({
    id,
    label: id,
    color: "",
    series: list,
    order: list.map((item) => item.key),
  });
  const groupsOf = (runs: RunSeries[]) =>
    experimentGroups(runs, {
      colors: colorGroups(sweep, "temperature", "light"),
      colorBy: "temperature",
      x: "density",
      parametersOf: (id) => sweep.find((item) => item.id === id)?.parameters,
      comparing: false,
    });

  it("draws single values against the swept parameter, repeats as mean and sd", () => {
    const values = { a: 1, b: 3, c: 5, d: 7 };
    const [results, ...rest] = groupsOf(
      Object.entries(values).map(([id, y]) => read(id, [series("diffusion", [0], [y])])),
    );
    expect(rest).toHaveLength(0);
    const panel = results?.charts[0]?.panel;
    expect(panel?.x).toBe("density");
    const [cold, hot] = panel?.lines ?? [];
    expect(cold?.series.points.map((point) => [point.step, point.y])).toEqual([
      [0.8, 2],
      [0.9, 5],
    ]);
    // Only density 0.8 was repeated: one error bar, the sample deviation of 1 and 3.
    expect(cold?.series.spread).toHaveLength(1);
    expect(cold?.series.spread?.[0]?.y).toBeCloseTo(Math.SQRT2);
    expect(hot?.series.points.map((point) => [point.step, point.y])).toEqual([[0.8, 7]]);
    expect(hot?.series.spread).toBeUndefined();
  });

  it("averages a run's replicas into one line, and keeps them apart when steps differ", () => {
    const replica = (n: number, steps: number[], ys: number[]) => ({
      ...series(`replica_${n}/pressure`, steps, ys),
      task: "produce",
    });
    const lines = (other: number[]) =>
      groupsOf([read("a", [replica(1, [0, 10], [1, 2]), replica(2, other, [3, 6])])])[0]?.charts[0]
        ?.panel.lines ?? [];
    expect(lines([0, 10]).map((line) => line.series.points.map((point) => point.y))).toEqual([
      [2, 4],
    ]);
    expect(lines([0, 20])).toHaveLength(2);
  });

  it("puts the last task first and lets an evaluation stand for its training", () => {
    const of = (task: string, item: ScalarSeries) => ({ ...item, task });
    const groups = groupsOf([
      read("a", [
        of("melt", series("melt/pressure", [0, 1], [1, 2])),
        of("fit", series("train/loss", [0, 1], [5, 4])),
        of("fit", series("eval/loss", [0, 1], [6, 5])),
      ]),
    ]);
    expect(groups.map((group) => group.title)).toEqual(["fit", "melt"]);
    expect(groups[0]?.charts[0]?.panel.lines.map((line) => line.series.key)).toEqual(["eval/loss"]);
  });
});
