import { describe, expect, it } from "@rstest/core";
import { parse, View } from "vega";
import { compileChart } from "@/__fixtures__/compileChart";
import locality from "@/__fixtures__/data/locality.mlp.vl.json";
import type { OverviewPalette } from "@/app/components/entity/gauges/vega/common";
import { figureSpec, figureTitle, parseFigure, seriesSpec } from "./panel-spec";

const palette = {
  status: {},
  accent: "var(--a)",
  ink: "var(--i)",
  muted: "var(--m)",
  rule: "var(--r)",
  ground: "var(--g)",
  font: "Geist Variable, sans-serif",
} as unknown as OverviewPalette;

const options = {
  time: false,
  log: false,
  yLabels: "format(datum.value, '~g')",
  raw: true,
};

type Layer = {
  mark: { type: string; opacity?: number; clip?: boolean };
  transform?: { filter: string }[];
  encoding: { x: { axis: { title?: string } } };
};
const layers = (spec: object): Layer[] => (spec as { layer: Layer[] }).layer;

describe("seriesSpec", () => {
  it("compiles: band, raw trace at 25 %, line, eval error bars and dots", async () => {
    const spec = seriesSpec(palette, options);
    await expect(compileChart(spec)).resolves.toBeDefined();
    const [band, raw, line, bars, dots] = layers(spec);
    expect(band?.mark).toMatchObject({ type: "area", opacity: 0.2, clip: true });
    expect(raw?.mark.opacity).toBe(0.25);
    expect(line?.mark.type).toBe("line");
    expect(bars?.mark.type).toBe("rule");
    expect(bars?.transform?.[0]?.filter).toBe("datum.dot");
    expect(dots?.mark.type).toBe("point");
  });

  it("clips every mark to the plot, hit targets too, and titles the x axis", () => {
    // An unclipped hit target above the y range made the fit autosize shrink the plot to 0 px.
    const drawn = layers(seriesSpec(palette, options));
    expect(drawn.every((layer) => layer.mark.clip === true)).toBe(true);
    expect(drawn[0]?.encoding.x.axis.title).toBe("step");
    const timed = layers(seriesSpec(palette, { ...options, time: true, xTitle: "time (ps)" }));
    expect(timed[0]?.encoding.x.axis.title).toBe("time (ps)");
  });

  it("omits the raw layer when raw is hidden, and compiles on a log time axis", async () => {
    const spec = seriesSpec(palette, { ...options, raw: false, log: true, time: true });
    expect(layers(spec).map((layer) => layer.mark.type)).toEqual([
      "area",
      "line",
      "rule",
      "point",
      "point",
    ]);
    await expect(compileChart(spec)).resolves.toBeDefined();
  });

  it("keeps the curves filling the plot unless a shared x range is given", () => {
    type Scaled = { encoding: { x: { scale: { domain?: number[] } } } };
    const free = layers(seriesSpec(palette, options))[0] as unknown as Scaled;
    expect(free.encoding.x.scale.domain).toBeUndefined();
    const shared = layers(seriesSpec(palette, { ...options, xDomain: [0, 500_000] }))[0];
    expect((shared as unknown as Scaled).encoding.x.scale.domain).toEqual([0, 500_000]);
  });

  it("takes a fixed y range and explicit ticks, and still compiles", async () => {
    type Y = { encoding: { y: { scale: { domain?: number[] }; axis: { values?: number[] } } } };
    const spec = seriesSpec(palette, {
      ...options,
      log: true,
      yDomain: [80, 2500],
      yValues: [100, 200, 500, 1000, 2000],
    });
    const line = layers(spec)[2] as unknown as Y;
    expect(line.encoding.y.scale.domain).toEqual([80, 2500]);
    expect(line.encoding.y.axis.values).toEqual([100, 200, 500, 1000, 2000]);
    await expect(compileChart(spec)).resolves.toBeDefined();
  });

  it("makes room for wider tick labels when new rows arrive", async () => {
    const rowsAt = (scale: number) =>
      [0, 1, 2].map((step) => ({
        x: step,
        y: scale * (step + 1),
        raw: 0,
        color: "#000",
        dash: "0",
      }));
    const view = new View(parse(await compileChart(seriesSpec(palette, options))), {
      renderer: "none",
    });
    const plotWidth = () => view.signal("width") as number;
    await view.width(300).height(200).data("rows", rowsAt(1)).runAsync();
    const narrowLabels = plotWidth();
    await view.data("rows", rowsAt(-1234567)).runAsync();
    expect(plotWidth()).toBeLessThan(narrowLabels);
  });

  it("draws in the app's type, never Vega's serif default", () => {
    const spec = seriesSpec(palette, options) as { config: { font: string } };
    expect(spec.config.font).toBe("Geist Variable, sans-serif");
  });
});

describe("figures", () => {
  const authored = parseFigure(
    JSON.stringify({
      title: "Potential energy convergence",
      width: 600,
      data: { values: [{ step: 0, energy: 1 }] },
      mark: "line",
      encoding: {
        x: { field: "step", type: "quantitative" },
        y: { field: "energy", type: "quantitative" },
      },
    }),
  );

  it("drops the authored title and size, paints in the file colour, and compiles", async () => {
    const spec = figureSpec(palette, authored, "var(--file)") as unknown as Record<string, unknown>;
    expect(spec.title).toBeUndefined();
    expect(spec.width).toBeUndefined();
    expect(spec.height).toBeUndefined();
    expect((spec.config as { line: { color: string } }).line.color).toBe("var(--file)");
    await expect(compileChart(spec as never)).resolves.toBeDefined();
  });

  it("reads the title for the panel", () => {
    expect(figureTitle(authored)).toBe("Potential energy convergence");
    expect(figureTitle({ title: { text: "T" } })).toBe("T");
    expect(figureTitle({})).toBeNull();
  });

  it("refuses a file that is not a Vega-Lite object", () => {
    expect(() => parseFigure("[1, 2]")).toThrow("not a Vega-Lite object");
  });
});

it("keeps the authored panel geometry, title, caption, scales and theme through compilation", async () => {
  const composed = figureSpec(palette, locality, "red");
  expect(composed).toEqual(locality);
  await expect(compileChart(composed)).resolves.toBeDefined();
  const left = locality.vconcat[0].hconcat?.[0];
  const layered = figureSpec(palette, { ...left, config: locality.config }, "red");
  expect(layered).toMatchObject({ layer: left?.layer, config: { axis: locality.config.axis } });
  await expect(compileChart(layered)).resolves.toBeDefined();
});

it("stacks side-by-side panels at full column width in a compact run page", async () => {
  const spec = figureSpec(palette, locality, "red", true);
  const stacked = spec as unknown as {
    vconcat: { vconcat?: { width: number }[]; hconcat?: unknown }[];
  };
  expect(stacked.vconcat[0].hconcat).toBeUndefined();
  expect(stacked.vconcat[0].vconcat?.map((panel) => panel.width)).toEqual([360, 360]);
  expect(stacked.vconcat.at(-1)).toEqual(locality.vconcat.at(-1));
  await expect(compileChart(spec)).resolves.toBeDefined();
});
