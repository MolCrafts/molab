import { describe, expect, it } from "@rstest/core";
import { attempt, grid, run } from "./__fixtures__/runs";
import {
  attemptChain,
  axesLedBy,
  axisToken,
  constantParameters,
  hasEarlierTrouble,
  matchesParameter,
  parameterFilterOf,
  varyingAxes,
} from "./experimentRuns";

describe("varyingAxes", () => {
  it("orders numeric axes first and their values by number, not by text", () => {
    const axes = varyingAxes(grid());
    expect(axes.map((axis) => axis.key)).toEqual(["alpha", "mode"]);
    expect(axes[0]?.values.map((value) => value.token)).toEqual(["1", "2", "10"]);
    expect(axes[0]?.numeric).toBe(true);
    expect(axes[1]?.numeric).toBe(false);
  });

  it("leaves out a parameter every run shares, and has none for one run", () => {
    expect(varyingAxes(grid()).some((axis) => axis.key === "steps")).toBe(false);
    expect(varyingAxes([run("only", { alpha: 1 })])).toEqual([]);
  });

  it("prints a value with the unit its key declares", () => {
    expect(axisToken(run("a", { dt_fs: 2 }), "dt_fs")).toBe("2 fs");
    expect(axisToken(run("a", {}), "dt_fs")).toBeNull();
  });
});

describe("constantParameters", () => {
  it("names the parameters equal in every run", () => {
    expect(constantParameters(grid())).toEqual([{ key: "steps", value: "100" }]);
  });

  it("does not call a parameter constant when one run never set it", () => {
    expect(constantParameters([run("a", { steps: 1 }), run("b", {})])).toEqual([]);
  });
});

describe("attempts", () => {
  const retried = run("a", {}, [attempt("e01", "cancelled"), attempt("e02", "succeeded")]);

  it("spells every attempt in order", () => {
    expect(attemptChain(retried)).toBe("e01 cancelled, e02 succeeded");
  });

  it("flags an earlier stopped attempt, not the latest one", () => {
    expect(hasEarlierTrouble(retried)).toBe(true);
    expect(hasEarlierTrouble(run("b", {}, [attempt("e01", "failed")]))).toBe(false);
    expect(
      hasEarlierTrouble(run("c", {}, [attempt("e01", "succeeded"), attempt("e02", "succeeded")])),
    ).toBe(false);
  });
});

describe("parameter filter", () => {
  const runs = [
    run("a", { alpha: 1, mode: "x" }),
    run("b", { alpha: 2, mode: "x" }),
    run("c", { alpha: 2, mode: "y" }),
  ];
  const axes = varyingAxes(runs);

  it("keeps a chosen parameter and value only when the runs have them", () => {
    expect(parameterFilterOf(axes, "alpha", "2").value).toBe("2");
    expect(parameterFilterOf(axes, "alpha", "7")).toMatchObject({ value: null });
    expect(parameterFilterOf(axes, "beta", "2")).toEqual({ axis: null, value: null });
  });

  it("passes every run for All, and only the value's runs otherwise", () => {
    const all = parameterFilterOf(axes, "alpha", null);
    expect(runs.filter((item) => matchesParameter(item, all))).toHaveLength(3);
    const two = parameterFilterOf(axes, "alpha", "2");
    expect(runs.filter((item) => matchesParameter(item, two)).map((item) => item.id)).toEqual([
      "b",
      "c",
    ]);
  });

  it("groups by the chosen parameter", () => {
    const mode = parameterFilterOf(axes, "mode", null).axis;
    expect(axesLedBy(axes, mode)[0]?.key).toBe("mode");
    expect(axesLedBy(axes, null).map((axis) => axis.key)).toEqual(axes.map((axis) => axis.key));
  });
});
