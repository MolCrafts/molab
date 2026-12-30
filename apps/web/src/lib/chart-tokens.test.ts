import { describe, expect, it } from "@rstest/core";
import {
  CHART_CATEGORY_PALETTE,
  CHART_INK,
  categoryColor,
  rankDash,
  TEMPERATURE_RAMP,
  temperatureColor,
} from "./chart-tokens";
import { STATUS_INK } from "./status-ink";

describe("chart colours (Foundations · Colour)", () => {
  it("uses the Foundations ink and system palette in both themes", () => {
    expect(CHART_INK).toEqual({ light: "#0C5DA5", dark: "#4F9BE0" });
    expect(CHART_CATEGORY_PALETTE.light.slice(0, 3)).toEqual(["#0C5DA5", "#A67C00", "#B5348E"]);
    expect(CHART_CATEGORY_PALETTE.dark.slice(0, 3)).toEqual(["#4F9BE0", "#D9A92E", "#E36FBF"]);
    expect(categoryColor(7)).toBe(CHART_CATEGORY_PALETTE.light[1]);
  });

  it("never colours a data series with a status hue", () => {
    for (const mode of ["light", "dark"] as const) {
      const status = new Set(Object.values(STATUS_INK[mode]).map((color) => color.toUpperCase()));
      const data = [
        CHART_INK[mode],
        ...CHART_CATEGORY_PALETTE[mode],
        ...TEMPERATURE_RAMP[mode].map((stop) => stop.color),
      ];
      for (const color of data) expect(status.has(color.toUpperCase())).toBe(false);
    }
  });

  it("keeps a temperature's colour absolute, interpolating between stops", () => {
    expect(temperatureColor(298)).toBe("#8064AA");
    expect(temperatureColor(473)).toBe("#3B2462");
    expect(temperatureColor(298, "dark")).toBe("#9F86CC");
    expect(temperatureColor(100)).toBe("#9A80BD");
    expect(temperatureColor(600)).toBe("#3B2462");
    expect(temperatureColor(315.5)).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("maps a light palette colour onto its dark counterpart", async () => {
    const { dataColorFor } = await import("./chart-tokens");
    expect(dataColorFor("#0C5DA5", "dark")).toBe("#4F9BE0");
    expect(dataColorFor("#a67c00", "dark")).toBe("#D9A92E");
    expect(dataColorFor("#8064AA", "dark")).toBe("#9F86CC");
    expect(dataColorFor("#0C5DA5", "light")).toBe("#0C5DA5");
    expect(dataColorFor("var(--x)", "dark")).toBe("var(--x)");
  });

  it("styles lines by rank: solid, long dash, short dash", () => {
    expect([0, 1, 2, 3].map(rankDash)).toEqual([
      [1, 0],
      [6, 3],
      [2, 2],
      [1, 0],
    ]);
  });
});
