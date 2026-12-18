import { describe, expect, it } from "@rstest/core";
import type { MetricsView } from "@/api/projects";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import {
  chartRows,
  kindCaption,
  legendOf,
  linearTicks,
  logTicks,
  type MetricsRun,
  metricsRunsOf,
  rowParameters,
  rowRuns,
  rowsOf,
  runFor,
  scopedRuns,
  selectLines,
  unionExtent,
  xExtent,
  yRange,
} from "./projectMetricsModel";

const run = (
  id: string,
  parameters: Record<string, unknown>,
  status: string,
  finishedAt: string,
  experimentName = "peo-gen0",
): WorkspaceRunRow =>
  ({
    id,
    name: id,
    projectId: "p",
    experimentId: "e",
    experimentName,
    parameters,
    executions: [{ executionId: "e01", status, createdAt: finishedAt, finishedAt }],
  }) as unknown as WorkspaceRunRow;

const VIEW: MetricsView = {
  name: "PEO size scan",
  rowsBy: "system",
  experiments: ["peo-gen0"],
  overlay: { metric: "eval/F_RMSE", unit: "meV/Å", source: "train-monitor" },
  panels: [
    { metric: "rho", title: "density", unit: "g/cm³", source: "teacher-md", xPerStep: 0.001 },
    { metric: "F_RMSE", unit: "meV/Å", source: "train-monitor" },
  ],
  sharedX: false,
  planned: ["peo_dp25_n10"],
};

// The lab's shapes: a failed monitor superseded by a stopped rerun, teacher MD per system.
const RUNS: MetricsRun[] = metricsRunsOf([
  run(
    "m1",
    { job: 6852000, kind: "train-monitor", system: "peo_dp5_n4" },
    "failed",
    "2026-12-17T10:00:00Z",
  ),
  run(
    "m2",
    { job: 6852172, kind: "train-monitor", system: "peo_dp5_n4", step: 500000 },
    "stopped",
    "2026-12-16T10:00:00Z",
  ),
  run(
    "t1",
    { job: 6825291, kind: "teacher-md", system: "peo_dp5_n4" },
    "succeeded",
    "2026-12-10T10:00:00Z",
  ),
  run(
    "m3",
    { job: 6853500, kind: "train-monitor", system: "peo_dp25_n25" },
    "succeeded",
    "2026-12-16T10:00:00Z",
  ),
  run(
    "m4",
    { job: 6852861, kind: "train-monitor", system: "peo_dp25_n4" },
    "succeeded",
    "2026-12-16T10:00:00Z",
  ),
  run("x", { kind: "train-monitor", system: "other" }, "succeeded", "2026-12-16T10:00:00Z", "cell"),
]);

const series = (key: string, points: [number, number][]): ScalarSeries => ({
  key,
  group: key.includes("/") ? key.slice(0, key.indexOf("/")) : "",
  points: points.map(([step, y]) => ({ step, y })) as ScalarSeries["points"],
  latest: points.at(-1)?.[1] ?? 0,
});

describe("project metrics rows", () => {
  it("keeps the view's experiments and orders rows naturally, planned last", () => {
    const scoped = scopedRuns(VIEW, RUNS);
    expect(scoped.map((item) => item.run.id)).not.toContain("x");
    expect(rowsOf(VIEW, scoped)).toEqual([
      { value: "peo_dp5_n4", index: 0, planned: false },
      { value: "peo_dp25_n4", index: 1, planned: false },
      { value: "peo_dp25_n25", index: 2, planned: false },
      { value: "peo_dp25_n10", index: 3, planned: true },
    ]);
  });

  it("offers parameters that vary, never the job id", () => {
    const keys = rowParameters(RUNS);
    expect(keys).toContain("system");
    expect(keys).toContain("kind");
    expect(keys).not.toContain("job");
  });

  it("feeds a panel from the newest run with a result, not a newer failure", () => {
    const scoped = scopedRuns(VIEW, RUNS);
    const monitor = VIEW.panels?.[1];
    if (!monitor) throw new Error("fixture");
    expect(runFor(VIEW, scoped, "peo_dp5_n4", monitor)?.run.id).toBe("m2");
    expect(rowRuns(VIEW, scoped, "peo_dp5_n4").map((item) => item.run.id)).toEqual(["m2", "t1"]);
    expect(runFor(VIEW, scoped, "peo_dp25_n4", VIEW.panels?.[0] ?? monitor)).toBeNull();
  });
});

describe("series selection", () => {
  const read = [
    series("train/F_RMSE", [
      [5000, 900],
      [10000, 400],
    ]),
    series("train/F_RMSE_sd", [
      [5000, 90],
      [10000, 40],
    ]),
    series("eval/F_RMSE", [[10000, 380]]),
    series("eval/F_RMSE_sd", [[10000, 30]]),
    series("rho/T573", [[0, 0.7]]),
    series("rho/T363b", [[0, 1.02]]),
    series("rho/T250", [[0, 1.18]]),
    series("rho/T363a", [[0, 1.0]]),
    series("rho/T473", [[0, 0.9]]),
  ];

  it("draws train as a band and eval as dots under a bare name", () => {
    const lines = selectLines("F_RMSE", read);
    expect(lines.map((line) => [line.label, line.dot, line.spread?.key])).toEqual([
      ["train", false, "train/F_RMSE_sd"],
      ["eval", true, "eval/F_RMSE_sd"],
    ]);
  });

  it("reads a group as one line per ramp temperature, cold to hot, once each", () => {
    const lines = selectLines("rho", read);
    expect(lines.map((line) => line.label)).toEqual(["250 K", "363 K", "473 K"]);
    expect(lines[1]?.key).toBe("rho/T363a");
  });

  it("takes an exact key alone", () => {
    expect(selectLines("eval/F_RMSE", read).map((line) => line.key)).toEqual(["eval/F_RMSE"]);
  });

  it("scales x per step, spreads the sd band and names the legend mark", () => {
    const [train] = selectLines("F_RMSE", read);
    if (!train) throw new Error("fixture");
    const line = { id: "m2:train", label: "train", color: "c", dash: 0, line: train };
    const rows = chartRows([line], 0.001, "meV/Å");
    expect(rows[0]).toMatchObject({ x: 5, y: 900, lo: 810, hi: 990, dash: "0", dot: false });
    expect(legendOf(line)).toMatchObject({ label: "train ± sd", mark: "band" });
    expect(legendOf({ ...line, legend: "peo_dp5_n4" }).label).toBe("peo_dp5_n4");
  });
});

describe("axes", () => {
  it("starts a step or time axis at zero and unions shared extents", () => {
    const rows = chartRows(
      selectLines("eval/F_RMSE", [
        series("eval/F_RMSE", [
          [50000, 400],
          [500000, 120],
        ]),
      ]).map((line) => ({ id: "a", label: "eval", color: "c", dash: 0, line })),
      null,
      null,
    );
    expect(xExtent(rows)).toEqual([0, 500000]);
    expect(unionExtent([[0, 60], null, [0, 270]])).toEqual([0, 270]);
    expect(unionExtent([null])).toBeNull();
  });

  it("ticks a log axis 1-2-5 per decade and a linear one at round steps", () => {
    expect(logTicks(80, 1250)).toEqual([100, 200, 500, 1000]);
    expect(linearTicks(0.75, 1.25)).toEqual([0.8, 1, 1.2]);
    const range = yRange(
      [{ y: 0.8 }, { y: 1.2 }] as unknown as Parameters<typeof yRange>[0],
      false,
    );
    expect(range?.labels).toBe("format(datum.value, '.1f')");
  });

  it("captions a run kind for readers", () => {
    expect(kindCaption("teacher-md")).toBe("teacher MD");
    expect(kindCaption("train-monitor")).toBe("train monitor");
  });
});
