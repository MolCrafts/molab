import {
  Checkbox,
  makeStyles,
  mergeClasses,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { StatusBadge } from "@/components/workbench/StatusBadge";

/**
 * Workspace runs (L05). Each row shows the status, title, experiment and latest attempt.
 * Click to preview, double-click or press Enter to open. Arrow keys move the preview.
 * A checkbox or a modified click selects. On narrow screens the experiment and
 * timing appear beneath the run title.
 */

import { type JSX, type KeyboardEvent, type MouseEvent, useMemo, useState } from "react";
import { formatSpan } from "@/app/components/entity";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { normalizeStatus, STATUS } from "@/app/status/vocabulary";
import { formatRelative, parseInstant } from "@/lib/format-time";
import { runExecutorFacet, runPresentationStatus, runStartedAt } from "./projections";
import { runLabel } from "./runTitle";
import type { WorkspaceRunRow } from "./types";
import { type MultiSelectState, nextSelection } from "./useRunMultiSelect";

const useLayoutStyles = makeStyles({
  small: { "@media (max-width:639px)": { display: "none" } },
  medium: { "@media (max-width:767px)": { display: "none" } },
  large: { "@media (max-width:1023px)": { display: "none" } },
  runs: {
    ...resultTableLayout.table,
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  thead: {
    position: "sticky",
    top: "0",
    zIndex: "10",
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  th: {
    height: "1.75rem",
    width: "1%",
    paddingInline: tokens.spacingHorizontalXS,
  },
  description: resultTableLayout.description,
  numericHeading: resultTableLayout.numericHeading,
  workspaceRunsTableTh: {
    ...resultTableLayout.compact,
    height: "1.75rem",
    paddingInline: tokens.spacingHorizontalS,
    fontWeight: tokens.fontWeightRegular,
  },
  tr: {
    height: "1.75rem",
    cursor: "default",
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      outline: "2px solid var(--colorStrokeFocus2)",
    },
    "@media (width < 40rem)": {
      height: "auto",
    },
  },
  workspaceRunsTableTr: {
    backgroundColor: tokens.colorBrandBackground2,
    "&:hover": {
      backgroundColor: tokens.colorBrandBackground2,
    },
  },
  workspaceRunsTableTr2: {
    backgroundColor: tokens.colorNeutralBackground1Hover,
    boxShadow: "inset 2px 0 0 var(--colorBrandStroke1)",
  },
  td: {
    paddingInline: tokens.spacingHorizontalXS,
  },
  workspaceRunsTableTd: {
    paddingInline: tokens.spacingHorizontalS,
  },
  workspaceRunsTableTd2: {
    ...resultTableLayout.description,
    paddingInline: tokens.spacingHorizontalS,
    "@media (width < 40rem)": {
      width: "100%",
      paddingBlock: "4px",
    },
  },
  runName: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  caption: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    "@media (width >= 40rem)": {
      display: "none",
    },
  },
  workspaceRunsTableTd3: {
    maxWidth: "18rem",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingInline: tokens.spacingHorizontalS,
    "@media (width < 40rem)": {
      display: "none",
    },
  },
  workspaceRunsTableText: {
    color: tokens.colorNeutralForeground2,
  },
  workspaceRunsTableTd4: {
    whiteSpace: "nowrap",
    paddingInline: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    "@media (width < 48rem)": {
      display: "none",
    },
  },
  workspaceRunsTableTd5: {
    paddingInline: tokens.spacingHorizontalS,
    ...resultTableLayout.numeric,
    "@media (width < 40rem)": {
      display: "none",
    },
  },
  workspaceRunsTableTd6: {
    paddingInline: tokens.spacingHorizontalS,
    ...resultTableLayout.numeric,
    color: tokens.colorNeutralForeground2,
    "@media (width < 40rem)": {
      display: "none",
    },
  },
  workspaceRunsTableTd7: {
    whiteSpace: "nowrap",
    paddingInline: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
    "@media (width < 48rem)": {
      display: "none",
    },
  },
  workspaceRunsTableTd8: {
    whiteSpace: "nowrap",
    paddingInline: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalXXL,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    "@media (width < 64rem)": {
      display: "none",
    },
  },
});

/** A run's key across served workspaces. */
export const workspaceRunKey = (run: Pick<WorkspaceRunRow, "workspaceKey" | "id">): string =>
  `${run.workspaceKey}:${run.id}`;

interface Row {
  run: WorkspaceRunRow;
  key: string;
  title: string;
  status: string;
  attempt: string | null;
  seconds: number | null;
  /** When it started (or was created), epoch ms. */
  at: number | null;
  target: string | null;
}

const STATUS_ORDER = [
  "failed",
  "interrupted",
  "running",
  "finalizing",
  "queued",
  "pending",
  "cancelled",
  "succeeded",
];

const latestOf = (run: WorkspaceRunRow) =>
  [...run.executions]
    .sort(
      (left, right) =>
        (parseInstant(left.startedAt ?? left.createdAt) ?? 0) -
        (parseInstant(right.startedAt ?? right.createdAt) ?? 0),
    )
    .at(-1) ?? null;

const rowOf = (run: WorkspaceRunRow, now: number): Row => {
  const latest = latestOf(run);
  const start = parseInstant(latest?.startedAt ?? null);
  const end = parseInstant(latest?.finishedAt ?? null);
  return {
    run,
    key: workspaceRunKey(run),
    title: runLabel(run),
    status: runPresentationStatus(run),
    attempt: latest ? `${latest.executionId} · ${latest.mode}` : null,
    seconds:
      latest?.durationSeconds ?? (start === null ? null : Math.max(0, (end ?? now) - start) / 1000),
    at: parseInstant(runStartedAt(run) ?? run.createdAt),
    target: runExecutorFacet(run, "target")[0] ?? run.targetHint ?? latest?.backend ?? null,
  };
};

type Column = "status" | "run" | "experiment" | "attempt" | "time" | "age" | "target" | "id";
export interface RunsSort {
  column: Column;
  dir: 1 | -1;
}
export const DEFAULT_RUNS_SORT: RunsSort = { column: "age", dir: 1 };

const sortValue = (row: Row, column: Column): unknown => {
  switch (column) {
    case "status":
      return STATUS_ORDER.indexOf(normalizeStatus(row.status));
    case "run":
      return row.title;
    case "experiment":
      return `${row.run.projectName} ${row.run.experimentName}`;
    case "attempt":
      return row.attempt;
    case "time":
      return row.seconds;
    case "age":
      // Newest first reads as “age ascending”.
      return row.at === null ? null : -row.at;
    case "target":
      return row.target;
    case "id":
      return row.run.id;
  }
};

const compare = (left: unknown, right: unknown): number => {
  if (left === right) return 0;
  if (left === null || left === undefined) return 1;
  if (right === null || right === undefined) return -1;
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left).localeCompare(String(right), undefined, { numeric: true });
};

export interface WorkspaceRunsTableProps {
  runs: readonly WorkspaceRunRow[];
  /** The run the Preview shows. */
  previewedKey: string | null;
  onPreview: (run: WorkspaceRunRow) => void;
  onOpen: (run: WorkspaceRunRow, background?: boolean) => void;
  selection: MultiSelectState;
  onSelectionChange: (next: MultiSelectState) => void;
  sort: RunsSort;
  onSortChange: (next: RunsSort) => void;
}

const HEADERS: readonly {
  column: Column;
  label: string;
  numeric?: boolean;
  visibility?: "small" | "medium" | "large";
}[] = [
  { column: "status", label: "status" },
  { column: "run", label: "run" },
  { column: "experiment", label: "experiment", visibility: "small" },
  { column: "attempt", label: "attempt", visibility: "medium" },
  { column: "time", label: "time", numeric: true, visibility: "small" },
  { column: "age", label: "age", numeric: true, visibility: "small" },
  { column: "target", label: "target", visibility: "medium" },
  { column: "id", label: "id", visibility: "large" },
];

export const WorkspaceRunsTable = ({
  runs,
  previewedKey,
  onPreview,
  onOpen,
  selection,
  onSelectionChange,
  sort,
  onSortChange,
}: WorkspaceRunsTableProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    const built = runs.map((run) => rowOf(run, now));
    return built.sort(
      (left, right) =>
        compare(sortValue(left, sort.column), sortValue(right, sort.column)) * sort.dir ||
        compare(left.title, right.title),
    );
  }, [runs, now, sort]);
  const order = useMemo(() => rows.map((row) => row.key), [rows]);
  const select = (index: number, modifiers: { shift: boolean; meta: boolean }): void =>
    onSelectionChange(nextSelection(selection, index, order, modifiers));
  const allSelected = rows.length > 0 && rows.every((row) => selection.selected.has(row.key));

  const onRowClick = (event: MouseEvent, row: Row, index: number): void => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      select(index, { shift: event.shiftKey, meta: event.metaKey || event.ctrlKey });
      return;
    }
    onPreview(row.run);
  };
  const onRowKey = (event: KeyboardEvent<HTMLTableRowElement>, row: Row, index: number): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = rows[index + (event.key === "ArrowDown" ? 1 : -1)];
      const element =
        event.key === "ArrowDown"
          ? event.currentTarget.nextElementSibling
          : event.currentTarget.previousElementSibling;
      if (next && element instanceof HTMLElement) {
        element.focus();
        onPreview(next.run);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      onOpen(row.run, event.metaKey || event.ctrlKey);
    } else if (event.key === " ") {
      event.preventDefault();
      select(index, { shift: event.shiftKey, meta: true });
    }
  };

  return (
    <Table aria-label="Runs" className={layoutStyles.runs}>
      <TableHeader className={layoutStyles.thead}>
        <TableRow>
          <TableHeaderCell scope="col" className={layoutStyles.th}>
            <Checkbox
              aria-label={allSelected ? "Deselect all runs" : "Select all runs"}
              checked={allSelected}
              onChange={() =>
                onSelectionChange({
                  selected: allSelected ? new Set() : new Set(order),
                  anchor: null,
                })
              }
            />
          </TableHeaderCell>
          {HEADERS.map((header) => {
            const active = sort.column === header.column;
            return (
              <TableHeaderCell
                key={header.column}
                scope="col"
                sortable
                sortDirection={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                className={mergeClasses(
                  layoutStyles.workspaceRunsTableTh,
                  header.column === "run" && layoutStyles.description,
                  header.visibility && layoutStyles[header.visibility],
                )}
                button={{
                  className: header.numeric ? layoutStyles.numericHeading : undefined,
                  title: header.column === "status" ? "Sort by status" : undefined,
                  onClick: () =>
                    onSortChange({ column: header.column, dir: active && sort.dir === 1 ? -1 : 1 }),
                }}
              >
                {header.label}
              </TableHeaderCell>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => {
          const selected = selection.selected.has(row.key);
          const previewed = previewedKey === row.key;
          return (
            <TableRow
              key={row.key}
              tabIndex={0}
              aria-selected={selected}
              aria-label={`${row.title} · ${STATUS[normalizeStatus(row.status)].word}`}
              onClick={(event) => onRowClick(event, row, index)}
              onDoubleClick={(event) => {
                if ((event.target as HTMLElement).closest("input")) return;
                onOpen(row.run);
              }}
              onKeyDown={(event) => onRowKey(event, row, index)}
              className={mergeClasses(
                layoutStyles.tr,
                selected && layoutStyles.workspaceRunsTableTr,
                previewed && !selected && layoutStyles.workspaceRunsTableTr2,
              )}
            >
              <TableCell className={layoutStyles.td}>
                <Checkbox
                  aria-label={`${selected ? "Deselect" : "Select"} ${row.title}`}
                  checked={selected}
                  onClick={(event) => event.stopPropagation()}
                  onChange={() => select(index, { shift: false, meta: true })}
                />
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd}>
                <StatusBadge status={row.status} />
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd2}>
                <span className={layoutStyles.runName} title={row.title}>
                  {row.title}
                </span>
                <span className={layoutStyles.caption}>
                  {row.run.experimentName}
                  {row.seconds === null ? "" : ` · ${formatSpan(row.seconds)}`}
                  {row.at === null ? "" : ` · ${formatRelative(new Date(row.at).toISOString())}`}
                </span>
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd3}>
                <span className={layoutStyles.workspaceRunsTableText}>{row.run.projectName} ›</span>{" "}
                {row.run.experimentName}
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd4}>
                {row.attempt ?? "—"}
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd5}>
                {row.seconds === null ? "—" : formatSpan(row.seconds)}
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd6}>
                {row.at === null
                  ? "—"
                  : formatRelative(new Date(row.at).toISOString()).replace(/ ago$/, "")}
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd7}>
                {row.target ?? "—"}
              </TableCell>
              <TableCell className={layoutStyles.workspaceRunsTableTd8}>{row.run.id}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
};
