import { TableSettingsRegular, TableSimpleRegular } from "@fluentui/react-icons";
/**
 * Experiment Runs (Figma L03-3 … L03-5): one 24px row per run — status glyph,
 * its title, each swept numeric value, time, the key results, target, id.
 * A filter bar (`status:` `driver:` `timestep_fs>`), sortable columns, and
 * selection by checkbox or ⌘ / ⇧ click, which swaps the filter bar for the
 * selection bar. A click previews the run (L12), double-click or ↵ opens it,
 * ↑↓ moves the preview.
 */

import {
  Button,
  Checkbox,
  Input,
  Menu,
  MenuItemCheckbox,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  ToggleButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DismissRegular, FilterRegular } from "@fluentui/react-icons";
import { type JSX, type KeyboardEvent, type MouseEvent, useMemo, useState } from "react";
import { nextSelection } from "@/app/compare/nextSelection";
import { EmptyState, formatSpan } from "@/app/components/entity";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { varyingParameterKeys } from "@/app/renderers/entityWorkbenchData";
import { attemptSeconds, attemptTarget, formatFigure } from "@/app/renderers/run/runStory";
import { useRunSiblings } from "@/app/renderers/run/useRunSiblings";
import { filterRuns } from "@/app/runs/runsFilter";
import { formatParameterValue, parameterUnit, runLabel } from "@/app/runs/runTitle";
import { SelectionActions } from "@/app/runs/SelectionActions";
import { normalizeStatus, STATUS } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { StatusBadge } from "@/components/workbench/StatusBadge";

const useLayoutStyles = makeStyles({
  numericHeading: resultTableLayout.numericHeading,
  description: resultTableLayout.description,
  th: {
    ...resultTableLayout.compact,
    height: "1.75rem",
    paddingInline: tokens.spacingHorizontalS,
    fontWeight: tokens.fontWeightRegular,
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  experimentRunsTableRow: {
    display: "flex",
    height: "36px",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  content: {
    backgroundColor: tokens.colorBrandBackground2,
  },
  filterField: {
    width: "min(24rem, 100%)",
    minWidth: "0",
  },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  filterRuns: {
    minWidth: "0",
    flex: "1",
    backgroundColor: "transparent",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
    "&::placeholder": {
      fontFamily: tokens.fontFamilyBase,
      color: tokens.colorNeutralForeground2,
    },
  },
  experimentRunsTableIcon: workbenchLayout.compactIcon,
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  experimentRunsTableRow2: {
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalS,
  },
  scrollArea: workbenchLayout.panelScroll,
  runs: {
    minWidth: "44rem",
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
  experimentRunsTableTh3: {
    height: "1.75rem",
    width: "1%",
    paddingInline: tokens.spacingHorizontalXS,
  },
  td: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
    color: tokens.colorNeutralForeground2,
  },
  tr: {
    cursor: "default",
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  experimentRunsTableTr: workbenchLayout.selectedRunRow,
  experimentRunsTableTr2: {
    backgroundColor: tokens.colorNeutralBackground1Hover,
    boxShadow: "inset 2px 0 0 var(--colorBrandStroke1)",
  },
  experimentRunsTableTd: {
    paddingInline: tokens.spacingHorizontalXS,
  },
  experimentRunsTableTd2: {
    paddingInline: tokens.spacingHorizontalS,
  },
  experimentRunsTableTd3: {
    ...resultTableLayout.description,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingInline: tokens.spacingHorizontalS,
  },
  experimentRunsTableTd4: {
    paddingInline: tokens.spacingHorizontalS,
    ...resultTableLayout.numeric,
  },
  experimentRunsTableTd5: {
    paddingInline: tokens.spacingHorizontalS,
    ...resultTableLayout.numeric,
  },
  experimentRunsTableTd6: {
    ...resultTableLayout.compact,
    paddingInline: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
  },
  fieldKey: { fontFamily: tokens.fontFamilyMonospace },
  experimentRunsTableTd7: {
    ...resultTableLayout.compact,
    paddingInline: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalXXL,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

/** Key-result columns shown at most. */
const MAX_RESULT_COLUMNS = 2;

interface Row {
  run: RunSummary;
  title: string;
  seconds: number | null;
  target: string | null;
  results: Record<string, unknown>;
}

type SortKey = { column: string; dir: 1 | -1 };

const STATUS_ORDER = [
  "failed",
  "interrupted",
  "running",
  "finalizing",
  "queued",
  "pending",
  "cancelled",
  "succeeded",
] as const;

const compare = (left: unknown, right: unknown): number => {
  if (left === right) return 0;
  if (left === null || left === undefined) return 1;
  if (right === null || right === undefined) return -1;
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left).localeCompare(String(right), undefined, { numeric: true });
};

/** The value a column sorts by. */
const cellValue = (row: Row, column: string): unknown => {
  if (column === "run") return row.title;
  if (column === "status") return STATUS_ORDER.indexOf(normalizeStatus(row.run.status) as never);
  if (column === "time") return row.seconds;
  if (column === "target") return row.target;
  if (column === "id") return row.run.id;
  if (column.startsWith("p:")) return row.run.parameters?.[column.slice(2)];
  if (column.startsWith("r:")) return row.results[column.slice(2)];
  return null;
};

export interface ExperimentRunsTableProps {
  runs: readonly RunSummary[];
  experimentId: string;
  filter: string;
  onNewRun: () => void;
  onFilterChange: (next: string) => void;
  onPreview: (run: RunSummary) => void;
  onOpen: (run: RunSummary, background?: boolean) => void;
  compareDisabledReason: string | null;
  onCompare: (runs: readonly RunSummary[]) => void;
  onChanged: () => void;
  /** The filter field; off when the page filters the runs before they reach the table. */
  showFilter?: boolean;
}

export const ExperimentRunsTable = ({
  runs,
  experimentId,
  filter,
  onNewRun,
  onFilterChange,
  onPreview,
  onOpen,
  compareDisabledReason,
  onCompare,
  onChanged,
  showFilter = true,
}: ExperimentRunsTableProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { siblings } = useRunSiblings({ id: "", experimentId }, { results: runs.length > 0 });
  const resultsOf = useMemo(
    () => new Map(siblings.map((sibling) => [sibling.id, sibling.results ?? {}])),
    [siblings],
  );
  const rows = useMemo(
    (): Row[] =>
      runs.map((run) => {
        const latest = run.executionHistory.at(-1);
        return {
          run,
          title: runLabel(run),
          seconds: latest ? attemptSeconds(latest) : null,
          target: attemptTarget(latest),
          results: resultsOf.get(run.id) ?? {},
        };
      }),
    [runs, resultsOf],
  );
  // Swept numeric values get columns; words already read in the title.
  const parameterKeys = useMemo(
    () =>
      varyingParameterKeys(runs.map((run) => ({ parameters: run.parameters ?? {} })))
        .filter((key) => runs.some((run) => typeof run.parameters?.[key] === "number"))
        .sort(),
    [runs],
  );
  const resultKeys = useMemo(() => {
    const seen: string[] = [];
    for (const row of rows) {
      for (const [key, value] of Object.entries(row.results)) {
        if (typeof value === "number" && !seen.includes(key)) seen.push(key);
      }
    }
    return seen.slice(0, MAX_RESULT_COLUMNS);
  }, [rows]);

  const [compact, setCompact] = useState(false);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const sweptColumns = parameterKeys.filter((key) => !hiddenColumns.includes("p:" + key));
  const resultColumns = resultKeys.filter((key) => !hiddenColumns.includes("r:" + key));
  const columns = [
    ...parameterKeys.map((key) => ["p:" + key, key]),
    ...resultKeys.map((key) => ["r:" + key, key]),
  ];
  // Until a header is clicked, rows sort by the first swept value (the sweep's own order).
  const [sortChoice, setSort] = useState<SortKey | null>(null);
  const sort: SortKey = sortChoice ?? {
    column: sweptColumns[0] ? `p:${sweptColumns[0]}` : "run",
    dir: 1,
  };
  const shown = useMemo(() => {
    const filtered = filterRuns(
      rows.map((row) => ({
        ...row,
        id: row.run.id,
        status: row.run.status,
        parameters: row.run.parameters ?? {},
      })),
      filter,
    );
    return [...filtered].sort(
      (left, right) =>
        compare(cellValue(left, sort.column), cellValue(right, sort.column)) * sort.dir ||
        compare(left.title, right.title),
    );
  }, [rows, filter, sort]);

  const order = useMemo(() => shown.map((row) => row.run.id), [shown]);
  const [selection, setSelection] = useState<{ selected: Set<string>; anchor: number | null }>({
    selected: new Set(),
    anchor: null,
  });
  const selected = runs.filter((run) => selection.selected.has(run.id));
  const select = (index: number, modifiers: { shift: boolean; meta: boolean }): void =>
    setSelection((current) => nextSelection(current, index, order, modifiers));
  const [focused, setFocused] = useState<string | null>(null);

  const onRowClick = (event: MouseEvent, row: Row, index: number): void => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      select(index, { shift: event.shiftKey, meta: event.metaKey || event.ctrlKey });
      return;
    }
    setFocused(row.run.id);
    onPreview(row.run);
  };
  const onRowKey = (event: KeyboardEvent<HTMLTableRowElement>, row: Row, index: number): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = shown[index + (event.key === "ArrowDown" ? 1 : -1)];
      const element =
        event.key === "ArrowDown"
          ? event.currentTarget.nextElementSibling
          : event.currentTarget.previousElementSibling;
      if (next && element instanceof HTMLElement) {
        element.focus();
        setFocused(next.run.id);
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

  const header = (column: string, label: string, numeric = false, title?: string) => {
    const active = sort.column === column;
    return (
      <TableHeaderCell
        key={column}
        scope="col"
        sortable
        sortDirection={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
        className={mergeClasses(layoutStyles.th, column === "run" && layoutStyles.description)}
        button={{
          className: numeric ? layoutStyles.numericHeading : undefined,
          title,
          onClick: () => setSort({ column, dir: active && sort.dir === 1 ? -1 : 1 }),
        }}
      >
        {column.startsWith("p:") || column.startsWith("r:") ? (
          <span className={layoutStyles.fieldKey}>{label}</span>
        ) : (
          label
        )}
      </TableHeaderCell>
    );
  };

  const allSelected = shown.length > 0 && shown.every((row) => selection.selected.has(row.run.id));

  return (
    <div className={layoutStyles.column}>
      <div
        className={mergeClasses(
          layoutStyles.experimentRunsTableRow,
          selected.length > 0 && layoutStyles.content,
        )}
      >
        {selected.length > 0 ? (
          <SelectionActions
            runs={selected}
            compareDisabledReason={compareDisabledReason}
            onCompare={() => onCompare(selected)}
            onClear={() => setSelection({ selected: new Set(), anchor: null })}
            onChanged={() => {
              setSelection({ selected: new Set(), anchor: null });
              onChanged();
            }}
          />
        ) : (
          <>
            {showFilter ? (
              <Input
                appearance="underline"
                contentBefore={<FilterRegular aria-hidden className={layoutStyles.icon} />}
                type="search"
                aria-label="Filter runs"
                placeholder="Filter"
                value={filter}
                onChange={(event) => onFilterChange(event.target.value)}
                className={layoutStyles.filterField}
                input={{ className: layoutStyles.filterRuns }}
                contentAfter={
                  filter ? (
                    <Tooltip content="Clear filter" relationship="label">
                      <Button
                        onClick={() => onFilterChange("")}
                        appearance="subtle"
                        size="small"
                        aria-label="Clear filter"
                        icon={
                          <DismissRegular
                            aria-hidden
                            className={layoutStyles.experimentRunsTableIcon}
                          />
                        }
                      />
                    </Tooltip>
                  ) : null
                }
              />
            ) : null}
            <Tooltip content="Compact rows" relationship="label">
              <ToggleButton
                appearance="subtle"
                size="small"
                checked={compact}
                icon={<TableSimpleRegular />}
                onClick={() => setCompact((value) => !value)}
              />
            </Tooltip>
            <Menu>
              <Tooltip content="Columns" relationship="label">
                <MenuTrigger disableButtonEnhancement>
                  <Button
                    size="small"
                    appearance="subtle"
                    disabled={!columns.length}
                    icon={<TableSettingsRegular />}
                  />
                </MenuTrigger>
              </Tooltip>
              <MenuPopover>
                <MenuList
                  checkedValues={{
                    columns: columns.map(([id]) => id).filter((id) => !hiddenColumns.includes(id)),
                  }}
                  onCheckedValueChange={(_, data) =>
                    setHiddenColumns(
                      columns.map(([id]) => id).filter((id) => !data.checkedItems.includes(id)),
                    )
                  }
                >
                  {columns.map(([id, label]) => (
                    <MenuItemCheckbox key={id} name="columns" value={id}>
                      {label}
                    </MenuItemCheckbox>
                  ))}
                </MenuList>
              </MenuPopover>
            </Menu>
          </>
        )}
      </div>
      {runs.length === 0 ? (
        <div className={layoutStyles.experimentRunsTableRow2}>
          <EmptyState
            title="No runs"
            action={
              <Button appearance="primary" onClick={onNewRun}>
                New run
              </Button>
            }
          />
        </div>
      ) : (
        <div className={layoutStyles.scrollArea}>
          <Table
            size={compact ? "extra-small" : "small"}
            aria-label="Runs"
            className={layoutStyles.runs}
          >
            <TableHeader className={layoutStyles.thead}>
              <TableRow>
                <TableHeaderCell scope="col" className={layoutStyles.experimentRunsTableTh3}>
                  <Checkbox
                    aria-label={allSelected ? "Deselect all runs" : "Select all runs"}
                    checked={allSelected}
                    onChange={() =>
                      setSelection({
                        selected: allSelected ? new Set() : new Set(shown.map((row) => row.run.id)),
                        anchor: null,
                      })
                    }
                  />
                </TableHeaderCell>
                {header("status", "Status", false, "Sort by status")}
                {header("run", "Run")}
                {sweptColumns.map((key) => header(`p:${key}`, key, true))}
                {header("time", "Time", true)}
                {resultColumns.map((key) => header(`r:${key}`, key, true))}
                {header("target", "Target")}
                {header("id", "ID")}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6 + sweptColumns.length + resultColumns.length}
                    className={layoutStyles.td}
                  >
                    <EmptyState
                      title={`No run matches “${filter}”.`}
                      action={<Button onClick={() => onFilterChange("")}>Clear filter</Button>}
                    />
                  </TableCell>
                </TableRow>
              ) : null}
              {shown.map((row, index) => {
                const isSelected = selection.selected.has(row.run.id);
                const isFocused = focused === row.run.id;
                return (
                  <TableRow
                    key={row.run.id}
                    tabIndex={0}
                    aria-selected={isSelected}
                    aria-label={`${row.title} · ${STATUS[normalizeStatus(row.run.status)].word}`}
                    onClick={(event) => onRowClick(event, row, index)}
                    onDoubleClick={(event) => {
                      if ((event.target as HTMLElement).closest("input")) return;
                      onOpen(row.run);
                    }}
                    onKeyDown={(event) => onRowKey(event, row, index)}
                    className={mergeClasses(
                      layoutStyles.tr,
                      isSelected && layoutStyles.experimentRunsTableTr,
                      isFocused && !isSelected && layoutStyles.experimentRunsTableTr2,
                    )}
                  >
                    <TableCell className={layoutStyles.experimentRunsTableTd}>
                      <Checkbox
                        aria-label={`${isSelected ? "Deselect" : "Select"} ${row.title}`}
                        checked={isSelected}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) =>
                          select(index, {
                            shift:
                              (event.nativeEvent as unknown as globalThis.MouseEvent).shiftKey ??
                              false,
                            meta: true,
                          })
                        }
                      />
                    </TableCell>
                    <TableCell className={layoutStyles.experimentRunsTableTd2}>
                      <StatusBadge status={row.run.status} />
                    </TableCell>
                    <TableCell className={layoutStyles.experimentRunsTableTd3} title={row.title}>
                      {row.title}
                    </TableCell>
                    {sweptColumns.map((key) => (
                      <TableCell key={key} className={layoutStyles.experimentRunsTableTd4}>
                        {row.run.parameters && key in row.run.parameters
                          ? formatParameterValue(key, row.run.parameters[key]).replace(
                              ` ${parameterUnit(key) ?? "\u0000"}`,
                              "",
                            )
                          : "—"}
                      </TableCell>
                    ))}
                    <TableCell className={layoutStyles.experimentRunsTableTd5}>
                      {row.seconds === null ? "—" : formatSpan(row.seconds)}
                    </TableCell>
                    {resultColumns.map((key) => {
                      const value = row.results[key];
                      return (
                        <TableCell key={key} className={layoutStyles.experimentRunsTableTd4}>
                          {typeof value === "number" ? formatFigure(value) : "—"}
                        </TableCell>
                      );
                    })}
                    <TableCell className={layoutStyles.experimentRunsTableTd6}>
                      {row.target ?? "—"}
                    </TableCell>
                    <TableCell className={layoutStyles.experimentRunsTableTd7}>
                      {row.run.id}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
};
