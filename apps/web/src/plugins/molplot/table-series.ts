/**
 * A table the run wrote (`rdf.csv`, `msd.csv`) as series: its first column is
 * x, every other numeric column a line. A plain table states no metric, so it
 * is MolPlot's to draw and never enters the Metrics tabs.
 */

import { delimiterFor, splitDelimited } from "@/app/assets/tablePreview";
import type { FigureSeries } from "./figure-model";

export const isTableFile = (file: { name: string }): boolean => /\.(csv|tsv)$/i.test(file.name);

const numberOf = (cell: string | undefined): number =>
  cell === undefined || cell.trim() === "" ? Number.NaN : Number(cell);

/** The table's lines; none when its first column is not numbers. */
export const tableSeries = (path: string, text: string): FigureSeries[] => {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  const [head] = lines;
  if (head === undefined) return [];
  const delimiter = delimiterFor(path, head);
  const cells = lines.map((line) => splitDelimited(line, delimiter));
  const first = cells[0] ?? [];
  const headed = first.some((cell) => Number.isNaN(numberOf(cell)));
  const names = first.map((cell, index) => (headed && cell.trim()) || `column ${index + 1}`);
  const rows = (headed ? cells.slice(1) : cells).filter((row) => !Number.isNaN(numberOf(row[0])));
  const [x = "x", ...columns] = names;
  return columns.flatMap((name, index): FigureSeries[] => {
    const points = rows.flatMap((row) => {
      const y = numberOf(row[index + 1]);
      const at = numberOf(row[0]);
      return Number.isFinite(y) ? [{ step: at, wall: at, y }] : [];
    });
    if (points.length === 0) return [];
    return [
      {
        id: `${path}\u0000${name}`,
        file: path,
        key: name,
        address: { group: "", quantity: name, line: null },
        x,
        unit: null,
        points,
        latest: points.at(-1)?.y ?? Number.NaN,
        timed: false,
        replayedFrom: [],
      },
    ];
  });
};
