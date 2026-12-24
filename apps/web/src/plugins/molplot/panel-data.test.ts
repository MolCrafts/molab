import { describe, expect, it } from "@rstest/core";
import type { PanelModel } from "./figure-model";
import {
  axisLabelExpr,
  DEFAULT_STYLE,
  logAxis,
  type MolplotStyle,
  panelLegend,
  panelNote,
  panelRows,
  panelValue,
  processLine,
  showsRaw,
} from "./panel-data";

const style = (patch: Partial<MolplotStyle> = {}): MolplotStyle => ({ ...DEFAULT_STYLE, ...patch });

const panel = (normalised: boolean, timed = false): PanelModel => ({
  id: "p",
  title: "temperature",
  unit: "K",
  note: null,
  normalised,
  lines: [
    {
      id: "f\u0000temperature",
      label: "temperature",
      color: "var(--c)",
      dash: 5,
      series: {
        id: "f\u0000temperature",
        file: "f",
        key: "temperature",
        address: { group: "", quantity: "temperature", line: null },
        unit: "K",
        points: [
          { step: 0, wall: 1000, y: 10 },
          { step: 10, wall: 2000, y: 20 },
          { step: 20, wall: 3000, y: 30 },
        ],
        latest: 30,
        timed,
        replayedFrom: [],
      },
    },
  ],
});

describe("processLine", () => {
  it("normalises raw to [0, 1] before smoothing", () => {
    const { raw, y } = processLine([10, 20, 30], true, style({ smoothing: 0.5 }));
    expect(raw).toEqual([0, 0.5, 1]);
    expect(y[0]).toBeCloseTo(0);
    expect(y[2]).toBeLessThan(1);
  });

  it("drops a lone spike before the EMA, leaving the raw trace intact", () => {
    const values = Array.from({ length: 30 }, (_, i) => (i === 20 ? 1000 : 1 + (i % 2) * 0.01));
    const { raw, y } = processLine(values, false, style({ smoothing: 0, spikeFilter: true }));
    expect(raw[20]).toBe(1000);
    expect(y[20]).toBeLessThan(2);
  });
});

describe("panelRows", () => {
  it("draws steps on the x axis, with a tooltip naming line, step and value", () => {
    const rows = panelRows(panel(false), style({ smoothing: 0 }));
    expect(rows.map((row) => row.x)).toEqual([0, 10, 20]);
    expect(rows[0].tip).toBe("temperature · step 0 · 10");
    expect(rows[0].dash).toBe("1");
  });

  it("draws a table as written: no smoothing, no clock, x under its own name", () => {
    const table = { ...panel(false), x: "r" };
    const rows = panelRows(table, style({ smoothing: 0.9, x: "time" }));
    expect(rows.map((row) => [row.x, row.y])).toEqual([
      [0, 10],
      [10, 20],
      [20, 30],
    ]);
    expect(rows[1]?.tip).toContain("r 10");
  });

  it("drops a line with no wall clock from a Time axis", () => {
    expect(panelRows(panel(false, false), style({ x: "time" }))).toEqual([]);
    expect(panelRows(panel(false, true), style({ x: "time" })).map((row) => row.x)).toEqual([
      1000, 2000, 3000,
    ]);
  });
});

describe("style rules", () => {
  it("shows the raw trace only behind a processed line", () => {
    expect(showsRaw(style({ smoothing: 0.6 }))).toBe(true);
    expect(showsRaw(style({ smoothing: 0 }))).toBe(false);
    expect(showsRaw(style({ smoothing: 0, spikeFilter: true }))).toBe(true);
    expect(showsRaw(style({ raw: false }))).toBe(false);
  });

  it("keeps a normalised panel linear", () => {
    expect(logAxis(style({ y: "log" }), panel(true))).toBe(false);
    expect(logAxis(style({ y: "log" }), panel(false))).toBe(true);
  });

  it("keeps a panel with values at or below zero linear, and says so", () => {
    const negative: PanelModel = {
      ...panel(false),
      lines: panel(false).lines.map((line) => ({
        ...line,
        series: { ...line.series, points: [{ step: 0, wall: 0, y: -1 }] },
      })),
    };
    expect(logAxis(style({ y: "log" }), negative)).toBe(false);
    expect(panelNote(style({ y: "log" }), negative)).toBe("linear: values ≤ 0");
    expect(panelNote(style(), negative)).toBeUndefined();
  });

  it("formats the y axis by notation and digits", () => {
    expect(axisLabelExpr(style({ notation: "auto", digits: 4 }))).toBe(
      "abs(datum.value) >= 1000 ? format(datum.value, '.4~s') : format(datum.value, '.4~g')",
    );
    expect(axisLabelExpr(style({ notation: "scientific", digits: 3 }))).toBe(
      "format(datum.value, '.2e')",
    );
    expect(axisLabelExpr(style({ notation: "decimal", digits: 2 }))).toBe(
      "format(datum.value, '.2~r')",
    );
  });

  it("shows the latest value unless the panel is normalised", () => {
    expect(panelValue(panel(false), style({ notation: "decimal", digits: 3 }))).toBe("30.0");
    expect(panelValue(panel(true), style())).toBeUndefined();
  });
});

describe("chart conventions", () => {
  const rmse = (mark: "line" | "errdot", spread = true): PanelModel => {
    const base = panel(false);
    const line = base.lines[0] as PanelModel["lines"][number];
    return {
      ...base,
      title: "eval/F_RMSE",
      unit: "meV/Å",
      lines: [
        {
          ...line,
          id: "f\u0000eval/F_RMSE",
          label: "eval",
          dash: 0,
          mark,
          series: {
            ...line.series,
            key: "eval/F_RMSE",
            spread: spread
              ? [
                  { step: 0, wall: 1000, y: 1 },
                  { step: 10, wall: 2000, y: 2 },
                ]
              : undefined,
          },
        },
      ],
    };
  };

  it("puts RMSE-like quantities on a log axis by default, others linear", () => {
    expect(DEFAULT_STYLE.y).toBe("auto");
    expect(logAxis(style(), rmse("errdot"))).toBe(true);
    expect(logAxis(style(), panel(false))).toBe(false);
    expect(logAxis(style({ y: "linear" }), rmse("errdot"))).toBe(false);
    expect(logAxis(style({ y: "log" }), panel(false))).toBe(true);
  });

  it("draws evaluations as measured dots with error bars from their sd", () => {
    const rows = panelRows(rmse("errdot"), style({ smoothing: 0.6 }));
    expect(rows.map((row) => [row.y, row.lo, row.hi, row.dot])).toEqual([
      [10, 9, 11, true],
      [20, 18, 22, true],
      [30, null, null, true],
    ]);
    expect(rows[0]?.tip).toBe("eval · step 0 · 10.0 ± 1.0");
  });

  it("lists in the legend only what the plot draws, with its mark", () => {
    const withBand = rmse("line");
    expect(panelLegend(withBand, panelRows(withBand, style()))).toEqual([
      { id: "f\u0000eval/F_RMSE", label: "eval ± sd", color: "var(--c)", mark: "band", dash: 0 },
    ]);
    expect(panelLegend(rmse("errdot"), [])).toEqual([]);
  });
});

describe("panelChartRows", () => {
  const long = (mark?: "errdot"): PanelModel => {
    const base = panel(false);
    const line = base.lines[0] as PanelModel["lines"][number];
    const points = Array.from({ length: 2000 }, (_, i) => ({
      step: i * 10_000,
      wall: 1000 + i,
      y: 300 + Math.sin(i / 40) * 50 + (i === 1234 ? 900 : 0),
    }));
    return {
      ...base,
      lines: [
        { ...line, ...(mark ? { mark } : {}), series: { ...line.series, points, latest: 0 } },
      ],
    };
  };

  it("builds rows only for the points drawn, each identical to its full row", async () => {
    const { panelChartRows } = await import("./panel-data");
    const full = panelRows(long(), style());
    const thin = panelChartRows(long(), style());
    expect(thin.length).toBeLessThanOrEqual(600);
    const byX = new Map(full.map((row) => [row.x, row]));
    for (const row of thin) {
      const { hit: _hit, ...rest } = row as typeof row & { hit?: boolean };
      // Smoothing ran over the whole series: a kept row's value is the full row's.
      expect(rest).toEqual(byX.get(row.x));
    }
    // The spike survives thinning (raw at step 12 340 000).
    expect(thin.some((row) => row.x === 1234 * 10_000)).toBe(true);
  });

  it("never thins measurements", async () => {
    const { panelChartRows } = await import("./panel-data");
    expect(panelChartRows(long("errdot"), style())).toHaveLength(2000);
  });
});
