import { describe, expect, it } from "@rstest/core";
import { compileChart } from "@/__fixtures__/compileChart";

import { sweepSpec, taskClockSpec } from "./chartSpecs";
import { clickedKey, type OverviewPalette } from "./common";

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
  font: "Geist Variable, sans-serif",
};

const window = { from: Date.parse("2026-11-01T00:00:00Z"), to: Date.parse("2026-11-02T00:00:00Z") };

describe("overview chart specs", () => {
  it.each([
    ["tasks on a clock", taskClockSpec(palette, 3, window)],
    [
      "sweep",
      sweepSpec(palette, {
        labels: ["0.5 fs", "1 fs"],
        log: true,
        domain: [1e-5, 1e-3],
        small: true,
      }),
    ],
  ])("%s compiles to Vega", async (_name, spec) => {
    await expect(compileChart(spec)).resolves.toBeTruthy();
  });
});

describe("selection values", () => {
  it("reads the clicked row's key and ignores chrome", () => {
    expect(clickedKey({ datum: { key: "run-1" } })).toBe("run-1");
    expect(clickedKey({ datum: {} })).toBeNull();
    expect(clickedKey(null)).toBeNull();
  });
});
