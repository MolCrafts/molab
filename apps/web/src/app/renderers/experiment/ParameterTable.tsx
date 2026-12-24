/**
 * Parameters in a table, dotted keys under their first segment. The caller
 * says what each key's cells hold; groups open and close here.
 */

import {
  Link,
  makeStyles,
  mergeClasses,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { Fragment, type JSX, type ReactNode } from "react";
import { Muted } from "@/app/components/entity/view";
import type {
  ParameterGroup,
  ParameterKey,
  ParameterValue,
} from "@/app/renderers/experiment/experimentParamsModel";
import { GroupTitle, useTableParts } from "@/app/renderers/experiment/TableParts";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  /** A key without a group lines up with the group names. */
  single: { paddingInlineStart: tokens.spacingHorizontalXXXL },
  nested: { paddingInlineStart: `calc(2 * ${tokens.spacingHorizontalXXL})` },
  values: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    overflow: "hidden",
    whiteSpace: "nowrap",
  },
  value: {
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    maxWidth: ui.measure.field,
    columnGap: tokens.spacingHorizontalXS,
    fontVariantNumeric: "tabular-nums",
  },
  text: { overflow: "hidden", textOverflow: "ellipsis" },
});

/** Beyond this many a key says how many values it takes and their range. */
const MAX_LISTED = 8;

export const FailedValue = (): JSX.Element => (
  <Tooltip content="Every run with this value failed" relationship="description">
    <span>
      <StatusIcon status="failed" />
    </span>
  </Tooltip>
);

/** The values a key takes; a glyph marks the ones no run survived. */
export const ParameterValues = ({ values }: { values: readonly ParameterValue[] }): JSX.Element => {
  const styles = useStyles();
  const many = values.length > MAX_LISTED;
  const numeric = values.every((entry) => typeof entry.value === "number");
  if (many && numeric) {
    return (
      <span className={styles.values}>
        {values[0]?.text} – {values.at(-1)?.text}
        <Muted>{values.length} values</Muted>
        {values.some((entry) => entry.failed) && <FailedValue />}
      </span>
    );
  }
  return (
    <span className={styles.values}>
      {(many ? values.slice(0, MAX_LISTED) : values).map((entry) => (
        <span key={entry.text} className={styles.value} title={entry.text}>
          {entry.failed && <FailedValue />}
          <span className={styles.text}>{entry.text}</span>
        </span>
      ))}
      {many && <Muted>and {values.length - MAX_LISTED} more</Muted>}
    </span>
  );
};

export interface ParameterColumn {
  id: string;
  label: string;
  numeric?: boolean;
  cell: (entry: ParameterKey) => ReactNode;
  /** On the row of a group. */
  group?: (group: ParameterGroup, open: boolean) => ReactNode;
}

export const ParameterTable = ({
  groups,
  columns,
  isOpen,
  onToggleGroup,
  selected,
  onSelect,
  meaningOf,
}: {
  groups: readonly ParameterGroup[];
  columns: readonly ParameterColumn[];
  isOpen: (head: string) => boolean;
  onToggleGroup: (head: string) => void;
  selected?: string | null;
  onSelect?: (key: string) => void;
  /** What the experiment declares the key means: its tooltip. */
  meaningOf: (key: string) => string | null;
}): JSX.Element => {
  const parts = useTableParts();
  const styles = useStyles();
  const grouped = groups.some((group) => group.keys.length > 1);
  const cellClass = (column: ParameterColumn): string =>
    column.numeric ? parts.number : parts.cell;

  const keyRow = (entry: ParameterKey, name: string, inset?: string): JSX.Element => {
    const label = onSelect ? (
      <Link as="button" appearance="subtle" onClick={() => onSelect(entry.key)}>
        {name}
      </Link>
    ) : (
      <span>{name}</span>
    );
    const meaning = meaningOf(entry.key);
    return (
      <TableRow
        key={entry.key}
        appearance={entry.key === selected ? "brand" : "none"}
        aria-selected={onSelect ? entry.key === selected : undefined}
      >
        <TableCell className={mergeClasses(parts.cell, inset)}>
          {meaning ? (
            <Tooltip content={meaning} relationship="description">
              {label}
            </Tooltip>
          ) : (
            label
          )}
        </TableCell>
        {columns.map((column) => (
          <TableCell key={column.id} className={cellClass(column)}>
            {column.cell(entry)}
          </TableCell>
        ))}
        <TableCell className={parts.flexible} />
      </TableRow>
    );
  };

  const groupRows = (group: ParameterGroup): JSX.Element => {
    const open = isOpen(group.head);
    return (
      <Fragment key={group.head}>
        <TableRow>
          <TableCell className={parts.cell}>
            <GroupTitle
              title={group.head}
              note={String(group.keys.length)}
              open={open}
              onToggle={() => onToggleGroup(group.head)}
            />
          </TableCell>
          {columns.map((column) => (
            <TableCell key={column.id} className={cellClass(column)}>
              {column.group?.(group, open)}
            </TableCell>
          ))}
          <TableCell className={parts.flexible} />
        </TableRow>
        {open && group.keys.map((entry) => keyRow(entry, entry.tail, styles.nested))}
      </Fragment>
    );
  };

  return (
    <div className={parts.scroll}>
      <Table size="small" className={parts.table} aria-label="Parameters">
        <TableHeader className={parts.header}>
          <TableRow>
            <TableHeaderCell className={parts.head}>Parameter</TableHeaderCell>
            {columns.map((column) => (
              <TableHeaderCell
                key={column.id}
                className={parts.head}
                button={column.numeric ? { className: parts.numberHead } : undefined}
              >
                {column.label}
              </TableHeaderCell>
            ))}
            <TableHeaderCell aria-hidden />
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => {
            const [only] = group.keys;
            return group.keys.length === 1 && only
              ? keyRow(only, only.key, grouped ? styles.single : undefined)
              : groupRows(group);
          })}
        </TableBody>
      </Table>
    </div>
  );
};
