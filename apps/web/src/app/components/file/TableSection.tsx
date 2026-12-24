/**
 * Delimited files as a chart or as rows, with the x column (and, for several
 * files, the y column) picked in one row above it.
 */

import { makeStyles, mergeClasses, ToggleButton, tokens } from "@fluentui/react-components";
import { type JSX, useMemo, useState } from "react";
import { BarGroup, BarPick } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";
import { LineLegend, TableChart, TableRows, useTableLines } from "./TableViews";
import { sharedColumns, type TableSource } from "./tableChart";

const useStyles = makeStyles({
  controls: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    flexShrink: 0,
    minWidth: 0,
    minHeight: ui.row.regular,
  },
  chart: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, minWidth: 0 },
  /** On the page inset; off where the host is already inset. */
  inset: { paddingInline: tokens.spacingHorizontalXXL },
});

export type TableMode = "chart" | "table";

/** A chart needs an x column and at least one more. */
export const canChart = (sources: readonly TableSource[]): boolean =>
  sharedColumns(sources).length > 1;

export const TableModeToggle = ({
  mode,
  onChange,
}: {
  mode: TableMode;
  onChange: (mode: TableMode) => void;
}): JSX.Element => (
  <BarGroup>
    {(["chart", "table"] as const).map((value) => (
      <ToggleButton
        key={value}
        size="small"
        appearance="subtle"
        checked={mode === value}
        onClick={() => onChange(value)}
      >
        {value === "chart" ? "Chart" : "Table"}
      </ToggleButton>
    ))}
  </BarGroup>
);

export const TableSection = ({
  label,
  sources,
  mode,
  inset = false,
}: {
  label: string;
  sources: readonly TableSource[];
  mode: TableMode;
  inset?: boolean;
}): JSX.Element => {
  const styles = useStyles();
  const columns = useMemo(() => sharedColumns(sources), [sources]);
  const [pickedX, setX] = useState<string | null>(null);
  const [pickedY, setY] = useState<string | null>(null);
  const [pickedSource, setSource] = useState<string | null>(null);
  const x = pickedX && columns.includes(pickedX) ? pickedX : (columns[0] ?? "");
  const rest = useMemo(() => columns.filter((column) => column !== x), [columns, x]);
  const y = pickedY && rest.includes(pickedY) ? pickedY : (rest[0] ?? "");
  // One file shows all its columns; several files are compared on one.
  const several = sources.length > 1;
  const ys = useMemo(() => (several ? [y] : rest), [several, y, rest]);
  const { lines, rows } = useTableLines(sources, x, ys);
  const source = sources.find((item) => item.key === pickedSource) ?? sources[0];
  const options = (values: readonly string[]) => values.map((value) => ({ value, label: value }));

  if (mode === "table")
    return (
      <>
        {several && source && (
          <div className={mergeClasses(styles.controls, inset && styles.inset)}>
            <BarPick
              label="File"
              value={source.key}
              options={sources.map((item) => ({ value: item.key, label: item.label }))}
              onChange={setSource}
            />
          </div>
        )}
        {source && <TableRows label={source.label} table={source.table} />}
      </>
    );
  return (
    <>
      <div className={mergeClasses(styles.controls, inset && styles.inset)}>
        <BarPick label="x" value={x} options={options(columns)} onChange={setX} />
        {several && <BarPick label="y" value={y} options={options(rest)} onChange={setY} />}
        <LineLegend lines={lines} />
      </div>
      <div className={mergeClasses(styles.chart, inset && styles.inset)}>
        <TableChart label={label} rows={rows} />
      </div>
    </>
  );
};
