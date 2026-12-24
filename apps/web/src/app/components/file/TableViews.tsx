/** A delimited table two ways: a line chart that fills its space, and numbered rows. */

import {
  Caption1,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import type { TablePreview } from "@/app/assets/tablePreview";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { Muted } from "@/app/components/entity/view";
import { plot } from "@/lib/chart-tokens";
import { occurrences } from "@/lib/occurrences";
import { ui } from "@/lib/ui-tokens";
import { useChartColors } from "@/lib/use-chart-colors";
import { axisLabelExpr, DEFAULT_STYLE } from "@/plugins/molplot/panel-data";
import { seriesSpec } from "@/plugins/molplot/panel-spec";
import { numericColumns, type TableLine, type TableSource, tableLines } from "./tableChart";

const useStyles = makeStyles({
  chart: {
    flexGrow: 1,
    minHeight: 0,
    overflow: "hidden",
    marginBlock: tokens.spacingVerticalM,
  },
  legend: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    minWidth: 0,
    overflowX: "auto",
    margin: 0,
    padding: 0,
    listStyleType: "none",
  },
  entry: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalSNudge,
    whiteSpace: "nowrap",
  },
  swatch: { width: ui.glyph.tiny, borderTop: `${tokens.strokeWidthThick} solid` },
  scroll: {
    flexGrow: 1,
    minHeight: 0,
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalL,
  },
  table: { width: "auto", minWidth: ui.ratio.half, fontVariantNumeric: "tabular-nums" },
  head: { position: "sticky", top: 0, backgroundColor: tokens.colorNeutralBackground1, zIndex: 1 },
  number: { width: ui.column.symbol, color: tokens.colorNeutralForeground3 },
  right: { textAlign: "right" },
  rightHead: { "& > *": { justifyContent: "flex-end" } },
});

const Y_LABELS = axisLabelExpr(DEFAULT_STYLE);

/** The lines a table chart draws, coloured for the theme. */
export const useTableLines = (
  sources: readonly TableSource[],
  x: string,
  ys: readonly string[],
) => {
  const colors = useChartColors();
  return useMemo(
    () => tableLines(sources, x, ys, colors.category, colors.categories.length),
    [sources, x, ys, colors],
  );
};

export const LineLegend = ({ lines }: { lines: readonly TableLine[] }): JSX.Element => {
  const styles = useStyles();
  return (
    <ul className={styles.legend} aria-label="Legend">
      {lines.map((line) => (
        <li key={line.key} className={styles.entry}>
          <span
            aria-hidden
            className={styles.swatch}
            style={{ borderColor: line.color, borderTopStyle: line.dash ? "dashed" : "solid" }}
          />
          <Caption1>{line.label}</Caption1>
        </li>
      ))}
    </ul>
  );
};

export const TableChart = ({
  label,
  rows,
}: {
  label: string;
  rows: ReturnType<typeof tableLines>["rows"];
}): JSX.Element => {
  const styles = useStyles();
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setHeight(Math.floor((entry?.contentRect.height ?? 0) - plot.frame.axis)),
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const data = useMemo(() => ({ rows }), [rows]);
  const options = {
    time: false,
    log: false,
    raw: false,
    // The x column is named by the pick above the chart.
    xTitle: "",
    yLabels: Y_LABELS,
  };
  return (
    <div ref={box} className={styles.chart}>
      {height > 0 && (
        <OverviewChart
          label={label}
          spec={(palette) => seriesSpec(palette, options)}
          specKey={JSON.stringify([options, height])}
          data={data}
          height={height}
        />
      )}
    </div>
  );
};

/** Rows with their line numbers; columns of numbers are right-aligned. */
export const TableRows = ({
  table,
  label,
}: {
  table: TablePreview;
  label: string;
}): JSX.Element => {
  const styles = useStyles();
  const numeric = useMemo(() => new Set(numericColumns(table)), [table]);
  const columns = occurrences(table.header, String);
  return (
    <div className={styles.scroll}>
      <Table size="small" aria-label={label} className={styles.table}>
        <TableHeader className={styles.head}>
          <TableRow>
            <TableHeaderCell className={styles.number} aria-label="Row" />
            {columns.map(({ value, key }) => (
              <TableHeaderCell
                key={key}
                className={numeric.has(value) ? styles.rightHead : undefined}
              >
                <Muted>{value}</Muted>
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {occurrences(table.rows, JSON.stringify).map(({ value: row, key }, index) => (
            <TableRow key={key}>
              <TableCell className={styles.number}>{index + 1}</TableCell>
              {columns.map(({ value: column, key: cell }, at) => (
                <TableCell key={cell} className={numeric.has(column) ? styles.right : undefined}>
                  {row[at] ?? ""}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

/** "200 of 4,000 rows", "121 rows". */
export const rowsText = (table: TablePreview): string => {
  const total = `${table.totalRows.toLocaleString()}${table.partial ? "+" : ""}`;
  return table.rows.length < table.totalRows
    ? `${table.rows.length} of ${total} rows`
    : `${total} rows`;
};
