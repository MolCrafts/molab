/**
 * MolPlot's one figure, as data: which series exist, which colour each file
 * takes, and how the series fall into panels for each Group by choice.
 *
 * - **Quantity** — a panel per metric (`metric-address.ts`); a colour per line
 *   of it (replica, split), or per file when each file has one, so the same
 *   quantity from two files sits in one panel in two colours.
 * - **Unit** — a panel per declared unit (`tags.unit`), its quantities
 *   overlaid in the file's colour and told apart by dash. A series with no
 *   declared unit keeps a panel of its own: molplot never guesses a unit.
 * - **File** — a panel per file; a colour per series. A file whose series do
 *   not share one unit is normalised, since raw values of different
 *   quantities on one axis say nothing.
 * - **None** — one panel; every series normalised to its own range, a colour
 *   per series.
 *
 * Series on different x columns (a run's steps, a table's `r`) never share a
 * panel, whatever the choice.
 *
 * Pure: no React, no DOM.
 */

import { isSplit, type MetricAddress, metricAddresses, metricId } from "./metric-address";
import type { SourceRead } from "./read-metrics";
import {
  buildScalarSeries,
  filterByTask,
  PALETTE,
  type ScalarPoint,
  type ScalarSeries,
  unitsOf,
} from "./scalar-series";

export type GroupBy = "quantity" | "unit" | "file" | "none";

export const GROUP_BY_OPTIONS: readonly { value: GroupBy; label: string }[] = [
  { value: "quantity", label: "Quantity" },
  { value: "unit", label: "Unit" },
  { value: "file", label: "File" },
  { value: "none", label: "None" },
];

/** One series of one file. */
export interface FigureSeries {
  id: string;
  file: string;
  key: string;
  address: MetricAddress;
  /** The x column's name when x is not the step: a table's first column. */
  x?: string;
  unit: string | null;
  points: readonly ScalarPoint[];
  latest: number;
  /** Every point has a measured wall clock. */
  timed: boolean;
  replayedFrom: readonly string[];
  /** The `<key>_sd` companion of the same file, drawn as this series' ± sd. */
  spread?: readonly ScalarPoint[];
}

/** How a line is drawn: a line (train), or dots with error bars on a thin line (eval). */
export type LineMark = "line" | "errdot";

export interface PanelLine {
  id: string;
  /** Names the line in a tooltip and, when colours are per series, the legend. */
  label: string;
  color: string;
  /** Dash pattern index; 0 is solid. */
  dash: number;
  series: FigureSeries;
  /** Defaults to "line"; `eval/…` series are "errdot". */
  mark?: LineMark;
}

/** An evaluation is a set of measurements: dots with error bars, not a trace. */
export const markOf = (key: string): LineMark =>
  /(^|\/)eval(\/|_|$)/i.test(key) ? "errdot" : "line";

/** Lines and files that differ among series of one panel, joined: "eval · b.log". */
const joined = (...parts: (string | null | undefined)[]): string =>
  parts.filter(Boolean).join(" · ");

const SPREAD_SUFFIX = /_(sd|std)$/;

/**
 * Fold each `<key>_sd` series into `<key>` of the same file (its ± sd band or
 * error bars). An `_sd` series without its base stays a series of its own.
 */
export const foldSpreads = (series: readonly FigureSeries[]): FigureSeries[] => {
  const byId = new Map(series.map((item) => [`${item.file}\u0000${item.key}`, item]));
  const folded = new Set<string>();
  const spreads = new Map<string, readonly ScalarPoint[]>();
  for (const item of series) {
    if (!SPREAD_SUFFIX.test(item.key)) continue;
    const base = `${item.file}\u0000${item.key.replace(SPREAD_SUFFIX, "")}`;
    if (!byId.has(base)) continue;
    spreads.set(base, item.points);
    folded.add(item.id);
  }
  return series
    .filter((item) => !folded.has(item.id))
    .map((item) => {
      const spread = spreads.get(`${item.file}\u0000${item.key}`);
      return spread ? { ...item, spread } : item;
    });
};

export interface PanelModel {
  id: string;
  title: string;
  /** The unit every line shares, if one does. */
  unit: string | null;
  note: string | null;
  normalised: boolean;
  /** Names x when it is not the step: a parameter, a table's first column. */
  x?: string;
  lines: PanelLine[];
}

const seriesId = (file: string, key: string): string => `${file}\u0000${key}`;

export const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1) || path;

/** One read's series as a figure draws them, each with its address. */
export const addressedSeries = (
  file: string,
  series: readonly ScalarSeries[],
  units: ReadonlyMap<string, string>,
): FigureSeries[] => {
  const addresses = metricAddresses(series);
  return series.map((item, index) => ({
    id: seriesId(file, item.key),
    file,
    key: item.key,
    address: addresses[index] as MetricAddress,
    unit: units.get(item.key) ?? null,
    points: item.points,
    latest: item.latest,
    timed: item.timed ?? false,
    replayedFrom: item.replayedFrom ?? [],
  }));
};

/** Every scalar series of every source, narrowed to one task (`null`: all). */
export const figureSeries = (sources: readonly SourceRead[], task: string | null): FigureSeries[] =>
  sources.flatMap((source) => {
    const records = filterByTask(source.records, task);
    return addressedSeries(source.path, buildScalarSeries(records), unitsOf(records));
  });

/** A palette colour per file, in list order: the checkbox and the legend share it. */
export const fileColors = (paths: readonly string[]): ReadonlyMap<string, string> =>
  new Map(paths.map((path, index) => [path, PALETTE[index % PALETTE.length]]));

/** File labels: the base name, or the attempt-relative path when two names collide. */
export const fileLabels = (paths: readonly string[]): ReadonlyMap<string, string> => {
  const counts = new Map<string, number>();
  for (const path of paths) counts.set(baseName(path), (counts.get(baseName(path)) ?? 0) + 1);
  return new Map(
    paths.map((path) => [path, (counts.get(baseName(path)) ?? 0) > 1 ? path : baseName(path)]),
  );
};

/** A key alone, or `key · file` when another file has the same key. */
const seriesLabels = (series: readonly FigureSeries[]): ReadonlyMap<string, string> => {
  const files = new Map<string, Set<string>>();
  for (const item of series) files.set(item.key, (files.get(item.key) ?? new Set()).add(item.file));
  return new Map(
    series.map((item) => [
      item.id,
      (files.get(item.key)?.size ?? 0) > 1 ? `${item.key} · ${baseName(item.file)}` : item.key,
    ]),
  );
};

/** Buckets in first-seen order. */
const bucket = <T>(items: readonly T[], keyOf: (item: T) => string): [string, T[]][] => {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    buckets.set(key, [...(buckets.get(key) ?? []), item]);
  }
  return [...buckets.entries()];
};

const sharedUnit = (series: readonly FigureSeries[]): string | null => {
  const unit = series[0]?.unit ?? null;
  return unit !== null && series.every((item) => item.unit === unit) ? unit : null;
};

const joinNotes = (...notes: (string | null)[]): string | null => {
  const kept = notes.filter((note): note is string => Boolean(note));
  return kept.length > 0 ? kept.join(" · ") : null;
};

const replayNote = (series: readonly FigureSeries[]): string | null => {
  const sources = [...new Set(series.flatMap((item) => item.replayedFrom))].sort();
  return sources.length > 0 ? `replayed from ${sources.join(", ")}` : null;
};

const distinctKeys = (series: readonly FigureSeries[]): string[] => [
  ...new Set(series.map((item) => item.key)),
];

interface Paint {
  labels: ReadonlyMap<string, string>;
  fileColor: (file: string) => string;
  seriesColor: (id: string) => string;
}

const byFile =
  (paint: Paint) =>
  (series: FigureSeries, dash: number): PanelLine => ({
    id: series.id,
    label: paint.labels.get(series.id) ?? series.key,
    color: paint.fileColor(series.file),
    dash,
    series,
    mark: markOf(series.key),
  });

const bySeries =
  (paint: Paint) =>
  (series: FigureSeries): PanelLine => ({
    id: series.id,
    label: paint.labels.get(series.id) ?? series.key,
    color: paint.seriesColor(series.id),
    dash: 0,
    series,
    mark: markOf(series.key),
  });

const quantityPanels = (series: readonly FigureSeries[], paint: Paint): PanelModel[] =>
  bucket(series, (item) => metricId(item.address)).map(([id, items]) => {
    const names = [...new Set(items.map((item) => item.address.line))];
    const files = [...new Set(items.map((item) => item.file))];
    const lines =
      names.length === 1
        ? items.map((item) => byFile(paint)(item, 0))
        : items.map((item) => ({
            ...byFile(paint)(item, files.indexOf(item.file)),
            label: joined(
              item.address.line ?? item.address.quantity,
              files.length > 1 ? baseName(item.file) : null,
            ),
            color: PALETTE[names.indexOf(item.address.line) % PALETTE.length] as string,
          }));
    return {
      id: `quantity:${id}`,
      title: id,
      unit: sharedUnit(items),
      note: replayNote(items),
      normalised: false,
      lines,
    };
  });

const unitPanels = (series: readonly FigureSeries[], paint: Paint): PanelModel[] =>
  bucket(series, (item) => (item.unit === null ? `key:${item.key}` : `unit:${item.unit}`)).map(
    ([id, items]) => {
      const keys = distinctKeys(items);
      const unit = items[0]?.unit ?? null;
      return {
        id: `unit:${id}`,
        title: unit ?? items[0]?.key ?? id,
        unit: null,
        note: joinNotes(unit === null ? null : keys.join(" · "), replayNote(items)),
        normalised: false,
        lines: items.map((item) => byFile(paint)(item, keys.indexOf(item.key))),
      };
    },
  );

const filePanels = (
  series: readonly FigureSeries[],
  paint: Paint,
  labels: ReadonlyMap<string, string>,
): PanelModel[] =>
  bucket(series, (item) => item.file).map(([file, items]) => {
    const unit = sharedUnit(items);
    // A table's columns are read against each other as written.
    const normalised = distinctKeys(items).length > 1 && unit === null && !items[0]?.x;
    return {
      id: `file:${file}`,
      title: labels.get(file) ?? baseName(file),
      unit,
      note: joinNotes(normalised ? "normalised" : null, replayNote(items)),
      normalised,
      lines: items.map(bySeries(paint)),
    };
  });

const nonePanel = (series: readonly FigureSeries[], paint: Paint): PanelModel[] =>
  series.length === 0
    ? []
    : [
        {
          id: "none",
          title: "All series",
          unit: null,
          note: joinNotes("normalised", replayNote(series)),
          normalised: true,
          lines: series.map(bySeries(paint)),
        },
      ];

/** The checked series, as panels for one Group by choice; x columns kept apart. */
export const groupPanels = (
  drawn: readonly FigureSeries[],
  groupBy: GroupBy,
  colors: ReadonlyMap<string, string>,
  labels: ReadonlyMap<string, string> = fileLabels([...new Set(drawn.map((s) => s.file))]),
): PanelModel[] => {
  const series = foldSpreads(drawn);
  const order = new Map(series.map((item, index) => [item.id, index]));
  const paint: Paint = {
    labels: seriesLabels(series),
    fileColor: (file) => colors.get(file) ?? PALETTE[0],
    seriesColor: (id) => PALETTE[(order.get(id) ?? 0) % PALETTE.length],
  };
  const panelsOf = (items: readonly FigureSeries[]): PanelModel[] => {
    if (groupBy === "unit") return unitPanels(items, paint);
    if (groupBy === "file") return filePanels(items, paint, labels);
    if (groupBy === "none") return nonePanel(items, paint);
    return quantityPanels(items, paint);
  };
  return bucket(series, (item) => item.x ?? "").flatMap(([x, items]) =>
    panelsOf(items).map((panel) => (x ? { ...panel, id: `${x}:${panel.id}`, x } : panel)),
  );
};

/** Training first, then what it is measured against. */
const SPLIT_ORDER = ["train", "val", "valid", "validation", "eval", "test"];

/** Lines in reading order: splits by role, then names naturally (replica_2 before replica_10). */
export const compareLines = (a: string | null, b: string | null): number => {
  const rank = (line: string | null): number =>
    isSplit(line) ? SPLIT_ORDER.indexOf((line as string).toLowerCase()) : SPLIT_ORDER.length;
  return rank(a) - rank(b) || (a ?? "").localeCompare(b ?? "", undefined, { numeric: true });
};
