import { describe, expect, it } from "@rstest/core";
import { linearTicks, logTicks, yRange } from "./axis-range";

describe("yRange", () => {
  it("ticks a log axis 1-2-5 per decade and a linear one at round steps", () => {
    expect(logTicks(80, 1250)).toEqual([100, 200, 500, 1000]);
    expect(linearTicks(0.75, 1.25)).toEqual([0.8, 1, 1.2]);
    const range = yRange(
      [
        { x: 0, y: 0.8 },
        { x: 1, y: 1.2 },
      ],
      false,
    );
    expect(range?.labels).toBe("format(datum.value, '.1f')");
  });

  it("prints every tick apart: the decimals of the step, one SI prefix for large values", () => {
    const labels = (lo: number, hi: number) => {
      const range = yRange(
        [
          { x: 0, y: lo },
          { x: 1, y: hi },
        ],
        false,
      );
      return { ticks: range?.ticks, labels: range?.labels };
    };
    // A 2.5 step needs one decimal: 0, 2.5, 5 must not read 0, 3, 5.
    expect(labels(0, 6)).toEqual({
      ticks: [0, 2.5, 5],
      labels: "format(datum.value, '.1f')",
    });
    // Six significant digits would print these all as -7400.2.
    expect(new Set(labels(-7400.26, -7400.2).ticks).size).toBeGreaterThan(1);
    expect(labels(-7400.26, -7400.2).labels).toBe("format(datum.value, '.3f')");
    expect(labels(20_000, 26_000)).toEqual({
      ticks: [20_000, 22_500, 25_000],
      labels: "datum.value === 0 ? '0' : format(datum.value / 1e3, '.1f') + 'k'",
    });
  });

  it("holds a measurement's whole error bar", () => {
    const range = yRange(
      [
        { x: 0, y: 5, dot: true, lo: 1, hi: 9 },
        { x: 1, y: 6, dot: true, lo: 5, hi: 7 },
      ],
      false,
    );
    expect(range?.domain[0]).toBeLessThan(1);
    expect(range?.domain[1]).toBeGreaterThan(9);
  });

  it("follows lines and dots, not bands: a warm-up spike is clipped, not ranged", () => {
    // E RMSE per atom of run 6852861: train starts at 641 at step 1 and settles near 1-7.
    const settled = [4.739, 7.076, 2.1, 1.6, 3.3, 1.9, 2.4, 1.2, 0.356];
    const rows = [
      { x: 1, y: 641.58 },
      ...settled.map((y, i) => ({ x: 10_001 + i * 61_250, y })),
      { x: 50_000, y: 3.127, dot: true },
    ];
    const range = yRange(rows, true);
    expect(range?.domain[1]).toBeCloseTo(7.076 * 1.25, 3);
    expect(range?.domain[0]).toBeCloseTo(0.356 / 1.25, 3);
  });

  it("ranges an evaluation dot even inside the warm-up span", () => {
    const range = yRange(
      [
        { x: 0, y: 900, dot: true },
        ...Array.from({ length: 12 }, (_, i) => ({ x: 100 + i * 10_000, y: 200 - i })),
      ],
      true,
    );
    expect(range?.domain[1]).toBeCloseTo(900 * 1.25, 3);
  });
});
