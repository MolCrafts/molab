import { describe, expect, it } from "@rstest/core";
import type { MetricRecordSample as MetricRecord } from "@/lib/contribution-types";
import { compareLines, figureSeries, fileColors, fileLabels, groupPanels } from "./figure-model";
import type { SourceRead } from "./read-metrics";
import { PALETTE } from "./scalar-series";
import { tableSeries } from "./table-series";

const scalar = (k: string, s: number, v: number, unit?: string): MetricRecord => ({
  t: "scalar",
  k,
  s,
  v,
  ...(unit ? { tags: { unit } } : {}),
});

const source = (path: string, records: MetricRecord[]): SourceRead => ({
  path,
  format: "test",
  label: "test",
  revision: 1,
  tailable: false,
  records,
});

const LOG = source("out/log.lammps", [
  scalar("temperature", 0, 300, "K"),
  scalar("temperature", 1, 301, "K"),
  scalar("pe", 0, -10, "eV"),
  scalar("ke", 0, 4, "eV"),
  scalar("press", 0, 1),
]);
const WAL = source("out/metrics.mlp.jsonl", [
  scalar("temperature", 0, 299, "K"),
  scalar("pe", 0, -11, "eV"),
]);
const SOURCES = [LOG, WAL];
const COLORS = fileColors(SOURCES.map((item) => item.path));

const titles = (groupBy: Parameters<typeof groupPanels>[1]) =>
  groupPanels(figureSeries(SOURCES, null), groupBy, COLORS).map((panel) => panel.title);

describe("figureSeries", () => {
  it("builds one series per key per file, with the declared unit", () => {
    const series = figureSeries(SOURCES, null);
    expect(series).toHaveLength(6);
    expect(series.find((item) => item.key === "press")?.unit).toBeNull();
    expect(series.find((item) => item.key === "pe")?.unit).toBe("eV");
  });
});

describe("fileLabels", () => {
  it("uses base names unless two collide", () => {
    const labels = fileLabels(["a/log.lammps", "b/log.lammps", "c/metrics.mlp.jsonl"]);
    expect([...labels.values()]).toEqual(["a/log.lammps", "b/log.lammps", "metrics.mlp.jsonl"]);
  });
});

describe("groupPanels", () => {
  it("Quantity: a panel per key, a colour per file", () => {
    expect(titles("quantity")).toEqual(["ke", "pe", "press", "temperature"]);
    const temperature = groupPanels(figureSeries(SOURCES, null), "quantity", COLORS)[3];
    expect(temperature.unit).toBe("K");
    expect(temperature.lines.map((line) => line.color)).toEqual([PALETTE[0], PALETTE[1]]);
    expect(temperature.normalised).toBe(false);
  });

  it("Unit: a panel per unit, quantities told apart by dash; no unit stays alone", () => {
    const panels = groupPanels(figureSeries(SOURCES, null), "unit", COLORS);
    expect(panels.map((panel) => panel.title)).toEqual(["eV", "press", "K"]);
    const energy = panels[0];
    expect(energy.note).toBe("ke · pe");
    expect(energy.lines.map((line) => [line.series.key, line.dash])).toEqual([
      ["ke", 0],
      ["pe", 1],
      ["pe", 1],
    ]);
  });

  it("File: a panel per file, normalised when its units differ", () => {
    const panels = groupPanels(figureSeries(SOURCES, null), "file", COLORS);
    expect(panels.map((panel) => panel.title)).toEqual(["log.lammps", "metrics.mlp.jsonl"]);
    expect(panels.every((panel) => panel.normalised)).toBe(true);
    expect(panels[0].note).toBe("normalised");
  });

  it("None: one normalised panel, a colour per series", () => {
    const [panel, ...rest] = groupPanels(figureSeries(SOURCES, null), "none", COLORS);
    expect(rest).toHaveLength(0);
    expect(panel.normalised).toBe(true);
    expect(new Set(panel.lines.map((line) => line.color)).size).toBe(6);
  });

  it("labels a key with its file only when two files share it", () => {
    const [panel] = groupPanels(figureSeries(SOURCES, null), "none", COLORS);
    const labels = panel.lines.map((line) => line.label);
    expect(labels).toContain("temperature · log.lammps");
    expect(labels).toContain("ke");
  });

  it("is empty when nothing is checked", () => {
    expect(groupPanels([], "none", COLORS)).toEqual([]);
  });
});

describe("spreads and marks", () => {
  it("folds a <key>_sd series into its base, and marks eval series as dots", async () => {
    const { foldSpreads, markOf } = await import("./figure-model");
    const series = (key: string) => ({
      id: `f\u0000${key}`,
      file: "f",
      key,
      address: { group: "", quantity: key, line: null },
      unit: null,
      points: [{ step: 0, wall: 0, y: 1 }],
      latest: 1,
      timed: false,
      replayedFrom: [],
    });
    const folded = foldSpreads([
      series("train/F_RMSE"),
      series("train/F_RMSE_sd"),
      series("orphan_sd"),
    ]);
    expect(folded.map((item) => [item.key, Boolean(item.spread)])).toEqual([
      ["train/F_RMSE", true],
      ["orphan_sd", false],
    ]);
    expect(["eval/F_RMSE", "train/F_RMSE", "speed"].map(markOf)).toEqual([
      "errdot",
      "line",
      "line",
    ]);
  });
});

describe("lines of one metric", () => {
  it("overlays splits and replicas, each in its own colour, and keeps tables apart", () => {
    const read = source("metrics.mlp.jsonl", [
      scalar("train/F_RMSE", 1, 1378, "meV/Å"),
      scalar("train/F_RMSE_sd", 1, 200, "meV/Å"),
      scalar("eval/F_RMSE", 50000, 450, "meV/Å"),
    ]);
    const table = tableSeries("rdf.csv", "r,F_RMSE\n0,1\n1,2\n");
    const panels = groupPanels(
      [...figureSeries([read], null), ...table],
      "quantity",
      fileColors(["metrics.mlp.jsonl", "rdf.csv"]),
    );
    expect(panels.map((panel) => [panel.title, panel.x, panel.lines.length])).toEqual([
      ["F_RMSE", undefined, 2],
      ["F_RMSE", "r", 1],
    ]);
    const lines = panels[0]?.lines ?? [];
    expect(new Set(lines.map((line) => line.color)).size).toBe(2);
    expect(lines.find((line) => line.label === "train")?.series.spread).toHaveLength(1);
  });

  it("puts training before evaluation and counts replicas as numbers", () => {
    const names = ["replica_10", "eval", "replica_2", "train"];
    expect([...names].sort(compareLines)).toEqual(["train", "eval", "replica_2", "replica_10"]);
  });
});
