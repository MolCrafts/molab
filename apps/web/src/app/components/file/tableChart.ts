/** Delimited tables as chart lines: the numeric columns, one line per table and column. */

import type { TablePreview } from "@/app/assets/tablePreview";
import { formatValue } from "@/lib/format";
import { decimateRows, hitBudget, markHits, perLineBudget } from "@/plugins/molplot/decimate";
import { DASH_PATTERNS } from "@/plugins/molplot/panel-data";

export interface TableSource {
  key: string;
  label: string;
  table: TablePreview;
}

export interface TableLine {
  key: string;
  label: string;
  color: string;
  dash: number;
}

export type TableRowPoint = {
  key: string;
  x: number;
  y: number;
  raw: number;
  color: string;
  dash: string;
  tip: string;
  lo: null;
  hi: null;
  dot: boolean;
};

const numberOf = (cell: string | undefined): number | null => {
  const text = cell?.trim();
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};

/** Columns that hold numbers and nothing else (blank cells are gaps), in file order. */
export const numericColumns = (table: TablePreview): string[] =>
  table.header.filter((_, column) => {
    const filled = table.rows.map((row) => row[column]?.trim()).filter(Boolean);
    return filled.length > 0 && filled.every((cell) => numberOf(cell) !== null);
  });

/** Numeric columns every source has. */
export const sharedColumns = (sources: readonly TableSource[]): string[] => {
  const [first, ...rest] = sources.map((source) => numericColumns(source.table));
  return (first ?? []).filter((column) => rest.every((columns) => columns.includes(column)));
};

/**
 * One line per source and y column. A single source names its lines by column;
 * several sources are compared on their labels.
 */
export const tableLines = (
  sources: readonly TableSource[],
  x: string,
  ys: readonly string[],
  colorOf: (index: number) => string,
  colors: number,
): { lines: TableLine[]; rows: TableRowPoint[] } => {
  const plans = sources.flatMap((source) =>
    ys.map((y) => ({
      source,
      y,
      label: sources.length === 1 ? y : ys.length === 1 ? source.label : `${source.label} ${y}`,
    })),
  );
  const perLine = perLineBudget(plans.length);
  const drawn = plans.map(({ source, y, label }, index) => {
    const line: TableLine = {
      key: `${source.key}\u0000${y}`,
      label,
      color: colorOf(index),
      dash: Math.floor(index / colors) % DASH_PATTERNS.length,
    };
    const { header, rows } = source.table;
    const [xAt, yAt] = [header.indexOf(x), header.indexOf(y)];
    const points = rows.flatMap((row): TableRowPoint[] => {
      const [xValue, yValue] = [numberOf(row[xAt]), numberOf(row[yAt])];
      if (xValue === null || yValue === null) return [];
      return [
        {
          key: line.key,
          x: xValue,
          y: yValue,
          raw: yValue,
          color: line.color,
          dash: String(line.dash),
          tip: `${label} · ${x} ${formatValue(xValue)} · ${formatValue(yValue)}`,
          lo: null,
          hi: null,
          dot: false,
        },
      ];
    });
    return { line, rows: markHits(decimateRows(points, perLine), hitBudget(perLine)) };
  });
  return {
    lines: drawn.filter((item) => item.rows.length > 0).map((item) => item.line),
    rows: drawn.flatMap((item) => item.rows),
  };
};
