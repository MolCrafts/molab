/**
 * A two-parameter sweep as a grid of runs: one cell per combination, coloured
 * by the run's latest status. A cell whose run needed more than one attempt is
 * outlined, and a cell opens its run.
 */

import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import type { JSX } from "react";
import type { HeatmapCell, HeatmapLayout } from "@/app/renderers/experiment/runHeatmap";
import { STATUS, toneColor } from "@/app/status/vocabulary";

const useLayoutStyles = makeStyles({
  root: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingVerticalS,
  },
  scroll: {
    overflowX: "auto",
    paddingBottom: tokens.spacingVerticalXXS,
  },
  table: {
    borderCollapse: "separate",
    borderSpacing: "4px",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase100,
    color: tokens.colorNeutralForeground2,
  },
  head: {
    paddingInline: tokens.spacingHorizontalXS,
    textAlign: "center",
    fontWeight: tokens.fontWeightRegular,
  },
  rowHead: {
    paddingRight: tokens.spacingHorizontalXS,
    textAlign: "right",
    whiteSpace: "nowrap",
    fontWeight: tokens.fontWeightRegular,
  },
  hidden: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  },
  td: {
    padding: "0",
  },
  cell: {
    display: "block",
    boxSizing: "border-box",
    minWidth: "20px",
    width: "100%",
    height: "20px",
    padding: "0",
    borderRadius: tokens.borderRadiusSmall,
    ...shorthands.borderStyle("none"),
  },
  empty: {
    ...shorthands.border(tokens.strokeWidthThin, "dashed", tokens.colorNeutralStroke2),
  },
  waiting: {
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(tokens.strokeWidthThin),
    backgroundColor: "transparent",
  },
  retried: {
    outlineStyle: "solid",
    outlineWidth: tokens.strokeWidthThick,
    outlineOffset: "1px",
    outlineColor: tokens.colorNeutralForeground1,
  },
  count: {
    display: "block",
    textAlign: "center",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase100,
    lineHeight: "20px",
    color: tokens.colorNeutralForegroundInverted,
  },
  caption: {
    margin: "0",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  mono: {
    fontFamily: tokens.fontFamilyMonospace,
  },
});

const cellLabel = (layout: HeatmapLayout, cell: HeatmapCell): string => {
  const where = `${layout.rowKey} ${cell.row}, ${layout.columnKey} ${cell.column}`;
  if (cell.status === null) return `${where} · no run`;
  const more = cell.runIds.length > 1 ? ` · ${cell.runIds.length} runs` : "";
  const retried = cell.retried ? " · an earlier attempt stopped" : "";
  return `${where} · ${STATUS[cell.status].word}${more}${retried}`;
};

const Cell = ({
  layout,
  cell,
  onOpen,
}: {
  layout: HeatmapLayout;
  cell: HeatmapCell;
  onOpen: (runId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const label = cellLabel(layout, cell);
  const first = cell.runIds[0];
  if (cell.status === null || first === undefined) {
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className={mergeClasses(layoutStyles.cell, layoutStyles.empty)}
      />
    );
  }
  const spec = STATUS[cell.status];
  const color = toneColor(spec.tone);
  // Waiting work is an outline, as in every other chart of the status vocabulary.
  const waiting = spec.group === "queued";
  return (
    <Tooltip content={label} relationship="label">
      <Button
        appearance="transparent"
        onClick={() => onOpen(first)}
        className={mergeClasses(
          layoutStyles.cell,
          waiting && layoutStyles.waiting,
          cell.retried && layoutStyles.retried,
        )}
        style={waiting ? { borderColor: color } : { backgroundColor: color }}
      >
        {cell.runIds.length > 1 ? (
          <span className={layoutStyles.count}>{cell.runIds.length}</span>
        ) : null}
      </Button>
    </Tooltip>
  );
};

export const RunStatusHeatmap = ({
  layout,
  onOpen,
}: {
  layout: HeatmapLayout;
  onOpen: (runId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.root}>
      <div className={layoutStyles.scroll}>
        <table
          aria-label={`Run status by ${layout.rowKey} and ${layout.columnKey}`}
          className={layoutStyles.table}
        >
          <thead>
            <tr>
              <th scope="col" className={layoutStyles.rowHead}>
                <span className={layoutStyles.hidden}>
                  {layout.rowKey} by {layout.columnKey}
                </span>
              </th>
              {layout.columns.map((column) => (
                <th key={column} scope="col" className={layoutStyles.head}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {layout.rows.map((row, index) => (
              <tr key={row}>
                <th scope="row" className={layoutStyles.rowHead}>
                  {row}
                </th>
                {(layout.cells[index] ?? []).map((cell) => (
                  <td key={cell.column} className={layoutStyles.td}>
                    <Cell layout={layout} cell={cell} onOpen={onOpen} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={layoutStyles.caption}>
        <span className={layoutStyles.mono}>{layout.rowKey}</span> down,{" "}
        <span className={layoutStyles.mono}>{layout.columnKey}</span> across
        {layout.cells.some((cells) => cells.some((cell) => cell.retried))
          ? " · outlined: an earlier attempt stopped"
          : ""}
        {layout.unplaced > 0
          ? ` · ${layout.unplaced} ${layout.unplaced === 1 ? "run is" : "runs are"} not on the grid`
          : ""}
      </p>
    </div>
  );
};
