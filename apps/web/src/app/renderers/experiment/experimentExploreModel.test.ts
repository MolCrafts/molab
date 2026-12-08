import { describe, expect, it } from "@rstest/core";
import { filterExplore } from "@/app/components/entity";
import { toneColor } from "@/app/status/vocabulary";
import { CHART_SERIES_PALETTE } from "@/lib/chart-tokens";
import { attempt, grid, run } from "./__fixtures__/runs";
import {
  exploreFacets,
  exploreItems,
  exploreStateFromFilter,
  groupLabelOf,
  runColors,
  scalarMetrics,
  scalarPlot,
} from "./experimentExploreModel";
import { varyingAxes } from "./experimentRuns";

const mixed = () =>
  grid().map((item) =>
    item.id === "r-2-a"
      ? run(item.id, item.parameters, [attempt("e01", "failed")])
      : item.id === "r-10-b"
        ? run(item.id, item.parameters, [
            attempt("e01", "finalizing", "2026-03-01T12:00:00Z", null),
          ])
        : item,
  );

const modelOf = (runs: ReturnType<typeof grid>) => {
  const axes = varyingAxes(runs);
  const items = exploreItems(runs, axes);
  return { axes, items, facets: exploreFacets(items, axes) };
};

describe("exploreItems", () => {
  it("groups by the first varying parameter and carries status and every axis as facets", () => {
    const { axes, items } = modelOf(grid());
    expect(groupLabelOf(axes)).toBe("alpha");
    expect(items.map((item) => item.group)).toEqual(["1", "1", "2", "2", "10", "10"]);
    expect(items[0]).toMatchObject({
      id: "r-1-a",
      label: "1 · a · 100",
      facets: { status: "succeeded", alpha: "1", mode: "a" },
    });
  });

  it("groups by status when nothing varies", () => {
    const { axes, items } = modelOf([run("only", { alpha: 1 }, [attempt("e01", "failed")])]);
    expect(groupLabelOf(axes)).toBe("status");
    expect(items[0]?.group).toBe("Failed");
  });
});

describe("exploreFacets", () => {
  it("offers the statuses the runs have, then one facet per varying parameter", () => {
    const { facets } = modelOf(mixed());
    expect(facets.map((facet) => facet.key)).toEqual(["status", "alpha", "mode"]);
    expect(facets[0]?.values.map((entry) => entry.value)).toEqual([
      "succeeded",
      "failed",
      "finalizing",
    ]);
    expect(facets[0]?.values[1]).toMatchObject({ label: "Failed", swatch: toneColor("failed") });
    expect(facets[1]).toMatchObject({ label: "alpha", mono: true });
    expect(facets[1]?.values.map((entry) => entry.value)).toEqual(["1", "2", "10"]);
  });
});

describe("exploreStateFromFilter", () => {
  const { items, facets } = modelOf(mixed());
  const shown = (filter: string): string[] =>
    filterExplore(items, exploreStateFromFilter(filter, facets)).map((item) => item.id);

  it("opens on every run without a filter", () => {
    expect(shown("")).toHaveLength(6);
  });

  it("keeps only the statuses a link names", () => {
    expect(shown("status:failed,interrupted")).toEqual(["r-2-a"]);
  });

  it("reads a chart group as every status in it", () => {
    expect(shown("status:running,queued")).toEqual(["r-10-b"]);
  });

  it("filters on a parameter value and combines terms", () => {
    expect(shown("alpha:2")).toEqual(["r-2-a", "r-2-b"]);
    expect(shown("status:succeeded alpha:2")).toEqual(["r-2-b"]);
  });

  it("keeps a value with a space in it whole", () => {
    const sweep = modelOf([run("a", { dt_fs: 1 }), run("b", { dt_fs: 2 })]);
    const state = exploreStateFromFilter("dt_fs:2 fs", sweep.facets);
    expect(filterExplore(sweep.items, state).map((item) => item.id)).toEqual(["b"]);
  });

  it("ignores a term that names no facet and searches for loose words", () => {
    expect(exploreStateFromFilter("driver:ase", facets).excluded).toEqual({});
    expect(exploreStateFromFilter("r-10", facets).query).toBe("r-10");
  });
});

describe("runColors", () => {
  const { axes, items } = modelOf(grid());

  it("gives runs sharing a value of the colour parameter one colour", () => {
    const colors = runColors(items, axes[1] ?? null);
    expect(colors.get("r-1-a")).toBe(CHART_SERIES_PALETTE[0]);
    expect(colors.get("r-10-a")).toBe(CHART_SERIES_PALETTE[0]);
    expect(colors.get("r-1-b")).toBe(CHART_SERIES_PALETTE[1]);
  });

  it("gives each run its own colour without a colour parameter", () => {
    const colors = runColors(items, null);
    expect(new Set(colors.values()).size).toBe(6);
  });

  it("draws a run with no value on the colour parameter in the neutral", () => {
    const loose = modelOf([...grid(), run("loose", { alpha: 1 })]);
    const mode = loose.axes.find((axis) => axis.key === "mode") ?? null;
    expect(runColors(loose.items, mode).get("loose")).toBeUndefined();
  });
});

describe("scalarPlot", () => {
  const { axes, items } = modelOf(grid());
  const results = new Map<string, Record<string, unknown> | null>([
    ["r-1-a", { energy: -1, note: "ok" }],
    ["r-2-a", { energy: -2 }],
    ["r-10-a", { energy: -3, drift: 0.5 }],
    ["r-1-b", { energy: -4 }],
    ["r-2-b", null],
  ]);

  it("lists the numeric results in first-seen order", () => {
    expect(scalarMetrics(items, results)).toEqual(["energy", "drift"]);
  });

  it("places each run on the X parameter and joins runs that share the rest", () => {
    const colors = runColors(items, axes[1] ?? null);
    const plot = scalarPlot(items, results, "energy", axes[0] ?? null, axes, colors);
    expect(plot.labels).toEqual(["1", "2", "10"]);
    expect(plot.missing).toBe(2);
    expect(plot.points.map((point) => [point.key, point.xOrder, point.y, point.series])).toEqual([
      ["r-1-a", 0, -1, "a"],
      ["r-1-b", 0, -4, "b"],
      ["r-2-a", 1, -2, "a"],
      ["r-10-a", 2, -3, "a"],
    ]);
    expect(plot.points[0]?.lineColor).toBe(CHART_SERIES_PALETTE[0]);
  });

  it("draws a line quietly when its runs differ in colour", () => {
    // Coloured by the X parameter itself: every point of a line has its own colour.
    const colors = runColors(items, axes[0] ?? null);
    const plot = scalarPlot(items, results, "energy", axes[0] ?? null, axes, colors);
    expect(plot.points.find((point) => point.key === "r-1-a")?.lineColor).toBeNull();
  });

  it("gives each run its own position when nothing varies", () => {
    const single = modelOf([run("only", { alpha: 1 })]);
    const plot = scalarPlot(
      single.items,
      new Map([["only", { energy: 2 }]]),
      "energy",
      null,
      single.axes,
      runColors(single.items, null),
    );
    expect(plot.labels).toEqual(["1"]);
    expect(plot.points[0]).toMatchObject({ x: "1", xOrder: 0, y: 2 });
  });
});
