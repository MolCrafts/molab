/**
 * Tests for the pure multi-run aggregation builders (ac-001..ac-005): overlay
 * colour grouping and x-axis modes, normalisation, the feasibility guard that
 * stops a per-step aggregate from silently drawing an empty chart, and the
 * strict same-step mean/errorband.
 */

import { describe, expect, it } from "@rstest/core";

import {
  type AggregateOptions,
  aggregateFeasibility,
  buildErrorbandConfig,
  buildMeanSeries,
  buildOverlayConfig,
  normalizeSeries,
  type RunSeries,
} from "./aggregateSeries";
import { PALETTE, type ScalarSeries } from "./scalar-series";

const OPTS: AggregateOptions = {
  xMode: "step",
  yScale: "linear",
  smoothing: 0,
  metricKey: "loss",
};

// A scalar series whose points sit on consecutive integer steps (step === wall
// === index) unless explicit steps are given.
const makeSeries = (key: string, ys: number[], startStep = 0, steps?: number[]): ScalarSeries => ({
  key,
  group: "",
  points: ys.map((y, i) => ({ step: steps ? steps[i] : startStep + i, wall: startStep + i, y })),
  latest: ys[ys.length - 1] ?? 0,
});

const run = (key: string, label: string, ys: number[], steps?: number[]): RunSeries => ({
  key,
  label,
  series: makeSeries("loss", ys, 0, steps),
});

const RUN_A = run("run-a", "run-a", [1.0, 0.8, 0.6]);
const RUN_B = run("run-b", "run-b", [2.0, 1.0, 0.4]);

interface ConfigShape {
  series: Array<{
    id: string;
    label?: string;
    color?: string;
    initialPoints?: Array<{ x: number; y: number }>;
  }>;
}

describe("buildOverlayConfig (ac-001)", () => {
  it("colours by label while keeping one series per run, x=step and y=value", () => {
    const config = buildOverlayConfig(
      [
        run("r1", "n-series", [1.0, 0.8, 0.6]),
        run("r2", "n-series", [2]),
        run("r3", "t-series", [3]),
      ],
      OPTS,
    ) as ConfigShape;
    // Two experiments → two colours, but three distinct series ids so molplot's
    // `detail` channel still draws three curves.
    expect(config.series.map((s) => s.color)).toEqual([PALETTE[0], PALETTE[0], PALETTE[1]]);
    expect(config.series.map((s) => s.id)).toEqual(["r1", "r2", "r3"]);
    expect(config.series.map((s) => s.label)).toEqual(["n-series", "n-series", "t-series"]);
    expect(config.series[0].initialPoints).toEqual([
      { x: 0, y: 1.0 },
      { x: 1, y: 0.8 },
      { x: 2, y: 0.6 },
    ]);
  });

  it("cycles the palette by group, not by row", () => {
    const many = Array.from({ length: PALETTE.length + 1 }, (_v, i) => run(`r${i}`, `g${i}`, [i]));
    const config = buildOverlayConfig(many, OPTS) as ConfigShape;
    expect(config.series[PALETTE.length].color).toBe(PALETTE[0]);
  });

  it("maps each series onto 0..1 under progress, collapsing a single point to 0", () => {
    const config = buildOverlayConfig(
      [
        run("epochs", "a", [1, 2, 3], [0, 1, 2]),
        run("md", "b", [1, 2, 3], [0, 5000, 10000]),
        run("one", "c", [7], [42]),
      ],
      { ...OPTS, xMode: "progress" },
    ) as ConfigShape;
    expect(config.series[0].initialPoints?.map((p) => p.x)).toEqual([0, 0.5, 1]);
    expect(config.series[1].initialPoints?.map((p) => p.x)).toEqual([0, 0.5, 1]);
    // No divide-by-zero for a single-point series.
    expect(config.series[2].initialPoints).toEqual([{ x: 0, y: 7 }]);
  });
});

describe("normalizeSeries", () => {
  it("divides by the first finite non-zero value, skipping a leading zero", () => {
    expect(normalizeSeries([0, 2, 4], "first")).toEqual([0, 1, 2]);
  });

  it("maps onto 0..1 under minmax, and to 0 for a flat series", () => {
    expect(normalizeSeries([10, 20, 30], "minmax")).toEqual([0, 0.5, 1]);
    expect(normalizeSeries([5, 5], "minmax")).toEqual([0, 0]);
  });
});

describe("aggregateFeasibility", () => {
  it("accepts replicas logged on the same steps, refuses a single run", () => {
    const result = aggregateFeasibility([
      makeSeries("loss", [1, 2, 3]),
      makeSeries("loss", [2, 3, 4]),
    ]);
    expect(result.ok).toBe(true);
    expect(result.common).toBe(3);
    expect(aggregateFeasibility([makeSeries("loss", [1, 2, 3])]).ok).toBe(false);
  });

  it("refuses runs whose step axes do not overlap, and says why", () => {
    const result = aggregateFeasibility([
      makeSeries("loss", [1, 2, 3], 0),
      makeSeries("loss", [1, 2, 3], 100),
    ]);
    expect(result.ok).toBe(false);
    expect(result.common).toBe(0);
    expect(result.reason).toContain("share no common step");
  });
});

describe("buildMeanSeries strict same-step alignment (ac-002, ac-004)", () => {
  it("averages only the common-step intersection and counts dropped steps", () => {
    const a = makeSeries("loss", [1.0, 0.8, 0.6], 0); // steps 0,1,2
    const b = makeSeries("loss", [2.0, 1.0, 0.4], 1); // steps 1,2,3
    const { mean, dropped } = buildMeanSeries([a, b]);
    // union {0,1,2,3} minus intersection {1,2} = 2 dropped
    expect(dropped).toBe(2);
    expect(mean.points.map((p) => p.step)).toEqual([1, 2]);
    // step 1: mean(0.8, 2.0) = 1.4 ; step 2: mean(0.6, 1.0) = 0.8
    expect(mean.points.map((p) => p.y)).toEqual([1.4, 0.8]);
  });
});

describe("buildErrorbandConfig (ac-003)", () => {
  it("produces a mean line plus ±sample-std boundary series", () => {
    const { config, dropped } = buildErrorbandConfig([RUN_A.series, RUN_B.series], OPTS);
    expect(dropped).toBe(0);
    const c = config as ConfigShape;
    const mean = c.series.find((s) => s.id === "mean");
    const upper = c.series.find((s) => s.id === "upper");
    const lower = c.series.find((s) => s.id === "lower");

    // sample std at step 0 over {1.0, 2.0}: sqrt(((1-1.5)^2+(2-1.5)^2)/(2-1)) = sqrt(0.5)
    const expectedStd0 = Math.sqrt(0.5);
    expect(mean?.initialPoints?.[0].y).toBeCloseTo(1.5, 10);
    expect(upper?.initialPoints?.[0].y).toBeCloseTo(1.5 + expectedStd0, 10);
    expect(lower?.initialPoints?.[0].y).toBeCloseTo(1.5 - expectedStd0, 10);
  });
});

describe("single-run degradation (ac-005)", () => {
  it("overlay → one series; mean → that run; errorband std → 0", () => {
    const overlay = buildOverlayConfig([RUN_A], OPTS) as ConfigShape;
    expect(overlay.series).toHaveLength(1);

    const { mean, dropped } = buildMeanSeries([RUN_A.series]);
    expect(dropped).toBe(0);
    expect(mean.points.map((p) => p.y)).toEqual([1.0, 0.8, 0.6]);

    const { config } = buildErrorbandConfig([RUN_A.series], OPTS);
    const c = config as ConfigShape;
    const meanS = c.series.find((s) => s.id === "mean");
    const upper = c.series.find((s) => s.id === "upper");
    // std = 0 with a single sample → band collapses onto the mean line
    expect(upper?.initialPoints?.map((p) => p.y)).toEqual(meanS?.initialPoints?.map((p) => p.y));
  });
});
