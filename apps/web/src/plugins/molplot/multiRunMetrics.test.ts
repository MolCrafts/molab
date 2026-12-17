/**
 * Cross-scope metric gathering: per-run failure isolation, metric coverage,
 * aggregate selection with its overlay fallback, and step-counter resets.
 * The pure builders it composes are owned by `aggregateSeries.test.ts`.
 */

import { describe, expect, it } from "@rstest/core";

import type { AggregateOptions, RunSeries } from "./aggregateSeries";
import {
  collectRunSeries,
  type MetricRunSource,
  pickKeySeries,
  type RunAllSeries,
  selectAggregateConfig,
  stepResets,
} from "./multiRunMetrics";
import type { ScalarSeries } from "./scalar-series";

const OPTS: AggregateOptions = { xMode: "step", yScale: "linear", smoothing: 0, metricKey: "loss" };

const series = (key: string, ys: number[], steps?: number[]): ScalarSeries => ({
  key,
  group: "",
  points: ys.map((y, i) => ({ step: steps ? steps[i] : i, wall: i, y })),
  latest: ys[ys.length - 1] ?? 0,
});

const run = (key: string, label: string, ys: number[], steps?: number[]): RunSeries => ({
  key,
  label,
  series: series("loss", ys, steps),
});

interface ConfigShape {
  series: Array<{ id: string; initialPoints?: { x: number; y: number }[] }>;
}

const source = (key: string, label: string): MetricRunSource => ({
  key,
  label,
  title: key,
  coords: { projectId: "p", experimentId: "e", runId: key, executionId: "e01" },
});

describe("selectAggregateConfig", () => {
  it("falls back to overlay and reports why when a mean is not meaningful", () => {
    const result = selectAggregateConfig(
      "mean",
      [run("a", "a", [1, 2, 3], [0, 1, 2]), run("b", "b", [1, 2, 3], [100, 200, 300])],
      OPTS,
    );
    expect(result.blockedReason).toContain("share no common step");
    // Overlay keeps both runs visible rather than drawing an empty mean.
    expect((result.config as ConfigShape).series).toHaveLength(2);
  });

  it("computes the mean when the steps do line up", () => {
    const result = selectAggregateConfig(
      "mean",
      [run("a", "a", [1, 3]), run("b", "b", [3, 5])],
      OPTS,
    );
    expect(result.blockedReason).toBeNull();
    expect((result.config as ConfigShape).series[0].initialPoints).toEqual([
      { x: 0, y: 2 },
      { x: 1, y: 4 },
    ]);
  });

  it("never blocks overlay", () => {
    const result = selectAggregateConfig("overlay", [run("a", "a", [1])], OPTS);
    expect(result.blockedReason).toBeNull();
  });
});

describe("metric coverage across a mixed set", () => {
  const perRunAll: RunAllSeries[] = [
    { key: "a", label: "a", title: "a", series: [series("loss", [1]), series("acc", [1])] },
    { key: "b", label: "b", title: "b", series: [series("loss", [1])] },
  ];

  it("skips runs that lack the chosen key rather than emitting an empty curve", () => {
    expect(pickKeySeries(perRunAll, "acc").map((r) => r.key)).toEqual(["a"]);
  });
});

describe("collectRunSeries", () => {
  it("isolates a failing run and keeps the rest with their colour group", async () => {
    const result = await collectRunSeries(
      async (coords) => {
        if (coords.runId === "bad") throw new Error("gone");
        return [{ t: "scalar", k: "loss", s: 0, w: "2026-01-01T00:00:00Z", v: 1 }];
      },
      [source("good", "n-series"), source("bad", "b")],
    );
    expect(result.perRunAll.map((r) => [r.key, r.label])).toEqual([["good", "n-series"]]);
    expect(result.failures).toEqual(["bad"]);
  });
});

describe("stepResets", () => {
  it("ignores the repeated row at a LAMMPS block boundary", () => {
    // A `run` command reprints its starting step, so the last row of one block
    // and the first of the next are the same step by design.
    expect(stepResets(series("d", [1, 2, 3, 4], [0, 1000, 1000, 2000]))).toBe(0);
  });

  it("counts each time the counter actually goes backwards", () => {
    // Minimisation iterations, then `reset_timestep 0`, then MD timesteps.
    expect(stepResets(series("d", [1, 2, 3, 4], [0, 10748, 0, 1000]))).toBe(1);
    expect(stepResets(series("d", [1, 2, 3, 4], [5, 0, 7, 0]))).toBe(2);
  });
});
