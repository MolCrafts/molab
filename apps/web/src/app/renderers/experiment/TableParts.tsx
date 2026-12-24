/**
 * What the runs and parameters tables share: columns sized to their content,
 * quiet headers, right-aligned numbers, and the first cell of a group row that
 * opens and closes its rows. Layout only; the table is Fluent's.
 */

import { Body1Strong, Button, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import { ChevronDownRegular, ChevronRightRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { Muted } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";

export const useTableParts = makeStyles({
  scroll: {
    flexGrow: 1,
    minHeight: 0,
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalL,
    [ui.media.compact]: { paddingInline: tokens.spacingHorizontalXS },
  },
  table: resultTableLayout.table,
  header: {
    position: "sticky",
    top: 0,
    zIndex: ui.layer.sticky,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  head: {
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground3,
  },
  // Glyph rows and plain text sit on one middle line.
  cell: { whiteSpace: "nowrap", "& > *": { verticalAlign: "middle" } },
  number: { ...resultTableLayout.numeric, "& > *": { verticalAlign: "middle" } },
  numberHead: resultTableLayout.numericHeading,
  afterNumber: resultTableLayout.afterNumeric,
  flexible: {
    ...resultTableLayout.description,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  /** Words of any length in a column between others: one line, cut at a field's width. */
  phrase: {
    display: "block",
    maxWidth: ui.measure.field,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  row: {
    cursor: "pointer",
    "&:focus-visible": {
      outline: `${ui.marker.rule} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: `calc(-1 * ${ui.marker.rule})`,
    },
  },
  inline: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalSNudge,
    // Fluent's Text sets its own wrapping.
    "& > *": { whiteSpace: "nowrap" },
  },
  /** A row under a group's chevron. */
  nested: { paddingInlineStart: tokens.spacingHorizontalXXXL },
});

/** "⌄ barostat 4": opens and closes the rows of a group. */
export const GroupTitle = ({
  title,
  note,
  open,
  onToggle,
}: {
  title: string;
  note?: string;
  open: boolean;
  onToggle: () => void;
}): JSX.Element => {
  const styles = useTableParts();
  return (
    <span className={styles.inline}>
      <Tooltip content={`${open ? "Close" : "Open"} ${title}`} relationship="label">
        <Button
          size="small"
          appearance="transparent"
          aria-expanded={open}
          icon={open ? <ChevronDownRegular /> : <ChevronRightRegular />}
          onClick={onToggle}
        />
      </Tooltip>
      <Body1Strong>{title}</Body1Strong>
      {note && <Muted>{note}</Muted>}
    </span>
  );
};
