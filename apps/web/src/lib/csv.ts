/** Tables as CSV files (RFC 4180). */

import { downloadText } from "./download";

export type CsvCell = string | number | null | undefined;

const cellText = (cell: CsvCell): string => {
  const text = cell === null || cell === undefined ? "" : String(cell);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export const csvText = (rows: readonly (readonly CsvCell[])[]): string =>
  rows.map((row) => `${row.map(cellText).join(",")}\r\n`).join("");

/** Save `rows` (the header first) as `<name>.csv`. */
export const downloadCsv = (name: string, rows: readonly (readonly CsvCell[])[]): void => {
  downloadText(csvText(rows), `${name}.csv`, "text/csv;charset=utf-8");
};
