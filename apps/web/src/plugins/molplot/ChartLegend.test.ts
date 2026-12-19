import { describe, expect, it } from "@rstest/core";

import { legendEntries } from "./ChartLegend";

const PALETTE = ["#a", "#b", "#c"];

describe("legendEntries", () => {
  it("folds series that share a label into one row and counts them", () => {
    // Colour follows the group: every seed of one experiment is one colour,
    // so five rows saying the same thing would be five times nothing.
    const entries = legendEntries(
      [
        { id: "s0", label: "nve", color: "#111" },
        { id: "s1", label: "nve", color: "#111" },
        { id: "s2", label: "npt", color: "#222" },
      ],
      PALETTE,
    );
    expect(entries).toEqual([
      { label: "nve", color: "#111", mark: "line", dash: 0, count: 2 },
      { label: "npt", color: "#222", mark: "line", dash: 0, count: 1 },
    ]);
  });

  it("falls back to the id when a series carries no label", () => {
    expect(legendEntries([{ id: "energy" }], PALETTE)[0].label).toBe("energy");
  });

  it("cycles the palette by entry, matching how the chart assigns colour", () => {
    const entries = legendEntries([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }], PALETTE);
    expect(entries.map((e) => e.color)).toEqual(["#a", "#b", "#c", "#a"]);
  });

  it("never lists a series the plot does not draw, and keeps each mark", () => {
    const entries = legendEntries([
      { id: "train", label: "train ± sd", mark: "band" },
      { id: "eval", label: "eval ± sd", mark: "errdot" },
      { id: "gone", label: "test", present: false },
    ]);
    expect(entries.map((entry) => [entry.label, entry.mark])).toEqual([
      ["train ± sd", "band"],
      ["eval ± sd", "errdot"],
    ]);
  });
});
