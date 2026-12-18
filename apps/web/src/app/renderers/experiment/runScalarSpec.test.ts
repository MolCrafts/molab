import { compileVegaLite } from "@molcrafts/ui-vega-lite";
import { describe, expect, it } from "@rstest/core";
import type { OverviewPalette } from "@/app/components/entity/gauges/vega/common";
import type { ScalarPoint } from "./experimentExploreModel";
import { runScalarSpec, scalarAxis } from "./runScalarSpec";

const palette: OverviewPalette = {
  status: {
    running: "rgb(0, 0, 255)",
    queued: "rgb(100, 100, 140)",
    interrupted: "rgb(200, 150, 0)",
    succeeded: "rgb(0, 160, 0)",
    failed: "rgb(220, 0, 0)",
    cancelled: "rgb(120, 120, 120)",
    stopped: "rgb(66, 66, 66)",
  },
  accent: "rgb(0, 95, 184)",
  ink: "rgb(36, 36, 36)",
  muted: "rgb(97, 97, 97)",
  rule: "rgb(229, 229, 229)",
  ground: "rgb(255, 255, 255)",
  font: "sans-serif",
};

const point = (y: number): ScalarPoint => ({
  key: `r${y}`,
  x: "1",
  xOrder: 0,
  y,
  series: "s",
  color: "red",
  lineColor: "red",
  tip: "",
});

describe("scalarAxis", () => {
  it("is linear with headroom for values of one magnitude", () => {
    expect(scalarAxis([point(10), point(20)], ["1"])).toMatchObject({
      log: false,
      domain: [9, 21],
      small: false,
    });
  });

  it("turns logarithmic when positive values span decades", () => {
    expect(scalarAxis([point(1e-5), point(1e-2)], ["1"])).toMatchObject({
      log: true,
      small: false,
    });
  });

  it("stays linear across zero and still has a domain for one value", () => {
    expect(scalarAxis([point(-1), point(100)], ["1"]).log).toBe(false);
    expect(scalarAxis([point(0)], ["1"]).domain).toEqual([-0.1, 0.1]);
  });
});

describe("runScalarSpec", () => {
  it.each([
    ["linear", scalarAxis([point(10), point(20)], ["1", "2"])],
    ["log", scalarAxis([point(1e-5), point(1e-2)], ["1 fs"])],
  ])("%s compiles to Vega", async (_name, axis) => {
    await expect(compileVegaLite(runScalarSpec(palette, axis))).resolves.toBeTruthy();
  });
});
