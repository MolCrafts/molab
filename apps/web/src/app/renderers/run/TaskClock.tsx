import { Button, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

/**
 * An attempt's tasks on its clock (L04): status and name in a column, beside a
 * chart of neutral bars whose status shows only as an end mark; a task that
 * never ran says why in words. Shared by the run Overview and its Preview.
 */

import type { JSX } from "react";
import { TaskClockChart } from "@/app/components/entity";
import type { ClockRow } from "@/app/renderers/run/runStory";
import { chartGroupOf } from "@/app/status/vocabulary";

const useLayoutStyles = makeStyles({
  compact: { width: `min(${ui.ratio.split}, ${ui.column.description})` },
  wide: {
    width: `min(${ui.ratio.split}, ${ui.column.description})`,
    [ui.media.regular]: { width: `min(${ui.ratio.split}, ${ui.measure.field})` },
  },
  row: {
    display: "flex",
    minWidth: "0",
    gap: tokens.spacingHorizontalL,
  },
  list: { listStyleType: "none", padding: 0, margin: 0 },
  ul: {
    flexShrink: "0",
  },
  li: {
    height: ui.row.compact,
  },
  taskClockRow: {
    display: "flex",
    height: ui.row.compact,
    width: "100%",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalXS,
    justifyContent: "flex-start",
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  taskClockLabel: {
    display: "flex",
    height: ui.row.compact,
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  content: {
    minWidth: "0",
    flex: "1",
  },
  taskClockLi: {
    display: "flex",
    height: ui.row.compact,
    alignItems: "center",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
});

/** The task rows align with their bars on the attempt clock. */
export const TaskClock = ({
  rows,
  onPreviewTask,
  compact = false,
}: {
  rows: readonly ClockRow[];
  onPreviewTask?: (taskId: string) => void;
  /** Use a compact task column in previews. */
  compact?: boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const started = rows.some((row) => row.start !== null);
  return (
    <div className={layoutStyles.row}>
      <ul
        className={mergeClasses(
          layoutStyles.list,
          layoutStyles.ul,
          compact ? layoutStyles.compact : layoutStyles.wide,
        )}
      >
        {rows.map((row) => (
          <li key={row.key} className={layoutStyles.li}>
            {onPreviewTask ? (
              <Button
                appearance="transparent"
                type="button"
                title={row.tip}
                onClick={() => onPreviewTask(row.key)}
                className={layoutStyles.taskClockRow}
              >
                <StatusIcon status={row.status} />
                <span className={layoutStyles.label}>{row.label}</span>
              </Button>
            ) : (
              // Without a preview to open, the name is a label, not a control.
              <span title={row.tip} className={layoutStyles.taskClockLabel}>
                <StatusIcon status={row.status} />
                <span className={layoutStyles.label}>{row.label}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
      {started ? (
        <div className={layoutStyles.content}>
          <TaskClockChart
            label="The attempt's tasks on its clock"
            tasks={rows.map((row) => ({
              key: row.key,
              start: row.start,
              end: row.end,
              status: chartGroupOf(row.status),
              note: row.note,
              tip: row.tip,
            }))}
            onPick={onPreviewTask}
          />
        </div>
      ) : (
        <ul className={mergeClasses(layoutStyles.list, layoutStyles.content)}>
          {rows.map((row) => (
            <li key={row.key} className={layoutStyles.taskClockLi}>
              {row.note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
