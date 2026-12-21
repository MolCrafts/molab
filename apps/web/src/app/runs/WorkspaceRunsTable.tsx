/**
 * Workspace runs (Figma "Runs" 207:2187). Each row is one run: its status glyph,
 * its label built from its parameters with the job id in muted monospace, its
 * experiment, how many attempts it took, their summed run time and when its
 * latest attempt finished. Click previews, double-click or Enter opens, arrow
 * keys move the preview; a checkbox or a modified click selects. A row's ⋯
 * menu (on hover and keyboard focus) opens, copies and deletes. While the
 * first answer loads the table keeps its header and columns and shows grey
 * rows; nothing spins over content.
 */
import {
  Button,
  Checkbox,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Skeleton,
  SkeletonItem,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { MoreHorizontalRegular } from "@fluentui/react-icons";
import { type JSX, type KeyboardEvent, type MouseEvent, useMemo, useState } from "react";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { normalizeStatus, STATUS, statusRank } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import {
  attemptsSeconds,
  buildRunLabel,
  formatDuration,
  formatRelative,
  parseInstant,
} from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { runExecutorFacet, runLatestFinishedAt, runPresentationStatus } from "./projections";
import { runLabel } from "./runTitle";
import type { WorkspaceRunRow } from "./types";
import { type MultiSelectState, nextSelection } from "./useRunMultiSelect";

const useLayoutStyles = makeStyles({
  runs: {
    ...resultTableLayout.table,
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  thead: {
    position: "sticky",
    top: "0",
    zIndex: ui.layer.sticky,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  th: {
    ...resultTableLayout.compact,
    height: ui.row.medium,
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  check: { width: ui.ratio.fit, paddingInline: tokens.spacingHorizontalXS },
  description: resultTableLayout.description,
  numericHeading: resultTableLayout.numericHeading,
  tr: {
    height: ui.row.medium,
    cursor: "default",
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    "&:hover": { backgroundColor: tokens.colorNeutralBackground1Hover },
    "&:focus-visible": {
      outline: `${ui.marker.rule} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: `calc(-1 * ${ui.marker.rule})`,
    },
    "&:hover .runs-row-menu, &:focus-within .runs-row-menu": { opacity: 1 },
  },
  selected: {
    backgroundColor: tokens.colorNeutralBackground1Selected,
    "&:hover": { backgroundColor: tokens.colorNeutralBackground1Selected },
  },
  previewed: { boxShadow: `inset ${ui.marker.rule} 0 0 ${tokens.colorBrandStroke1}` },
  td: { paddingInline: tokens.spacingHorizontalS, whiteSpace: "nowrap" },
  wide: { minWidth: ui.column.readout },
  numeric: { ...resultTableLayout.numeric, paddingInline: tokens.spacingHorizontalS },
  run: {
    ...resultTableLayout.description,
    paddingInline: tokens.spacingHorizontalS,
  },
  runLine: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  label: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
  jobId: {
    flexShrink: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  menuCell: { width: ui.ratio.fit, paddingInline: tokens.spacingHorizontalXS },
  menuButton: {
    opacity: 0,
    "&:focus-visible": { opacity: 1 },
    '&[aria-expanded="true"]': { opacity: 1 },
  },
  skeletonBar: { height: ui.glyph.tiny },
});

/** A run's key across served workspaces. */
export const workspaceRunKey = (run: Pick<WorkspaceRunRow, "workspaceKey" | "id">): string =>
  `${run.workspaceKey}:${run.id}`;

export type Column =
  "run" | "experiment" | "attempts" | "duration" | "finished" | "target" | "id" | "status";

/** The columns a person may hide or show (Columns menu), in table order. */
export const OPTIONAL_COLUMNS: readonly { column: Column; label: string; initial: boolean }[] = [
  { column: "experiment", label: "Experiment", initial: true },
  { column: "attempts", label: "Attempts", initial: true },
  { column: "duration", label: "Duration", initial: true },
  { column: "finished", label: "Finished", initial: true },
  { column: "target", label: "Target", initial: false },
  { column: "id", label: "Run id", initial: false },
];

export const DEFAULT_COLUMNS: ReadonlySet<Column> = new Set(
  OPTIONAL_COLUMNS.filter((item) => item.initial).map((item) => item.column),
);

export interface RunsSort {
  column: Column;
  dir: 1 | -1;
}
/** Newest finished first; runs in flight (no finish yet) on top. */
export const DEFAULT_RUNS_SORT: RunsSort = { column: "finished", dir: -1 };
export const SORTABLE_COLUMNS: readonly Column[] = [
  "status",
  "run",
  "experiment",
  "attempts",
  "duration",
  "finished",
  "target",
  "id",
];

interface Row {
  run: WorkspaceRunRow;
  key: string;
  label: string;
  jobId: string;
  status: string;
  attempts: number;
  seconds: number | null;
  finishedAt: number | null;
  target: string | null;
}

const rowOf = (run: WorkspaceRunRow, now: number): Row => {
  const { label, jobId } = buildRunLabel(run.parameters, runLabel(run));
  return {
    run,
    key: workspaceRunKey(run),
    label,
    jobId,
    status: runPresentationStatus(run),
    attempts: run.executions.length,
    seconds: attemptsSeconds(run.executions, now),
    finishedAt: parseInstant(runLatestFinishedAt(run)),
    target: runExecutorFacet(run, "target")[0] ?? run.targetHint ?? null,
  };
};

const sortValue = (row: Row, column: Column): unknown => {
  switch (column) {
    case "status":
      return statusRank(row.status);
    case "run":
      return row.label;
    case "experiment":
      return `${row.run.projectName} ${row.run.experimentName}`;
    case "attempts":
      return row.attempts;
    case "duration":
      return row.seconds;
    case "finished":
      // In flight has no finish yet: it sorts as the newest.
      return row.finishedAt ?? Number.POSITIVE_INFINITY;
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

/** What a row's ⋯ menu does with its run. */
export interface RunRowActions {
  onOpen: (run: WorkspaceRunRow) => void;
  onOpenMetrics: (run: WorkspaceRunRow) => void;
  onCopyJobId: (run: WorkspaceRunRow, jobId: string) => void;
  onCopyPath: (run: WorkspaceRunRow) => void;
  onDelete: (run: WorkspaceRunRow) => void;
  /** Why Delete is unavailable (read-only workspace), when it is. */
  deleteDeniedReason?: string | null;
}

export interface WorkspaceRunsTableProps {
  runs: readonly WorkspaceRunRow[];
  /** The first answer has not come yet: keep the header, draw grey rows. */
  loading?: boolean;
  /** The run the Preview shows. */
  previewedKey: string | null;
  onPreview: (run: WorkspaceRunRow) => void;
  onOpen: (run: WorkspaceRunRow, background?: boolean) => void;
  selection: MultiSelectState;
  onSelectionChange: (next: MultiSelectState) => void;
  sort: RunsSort;
  onSortChange: (next: RunsSort) => void;
  columns?: ReadonlySet<Column>;
  rowActions?: RunRowActions;
}

const HEADERS: readonly { column: Column; label: string; numeric?: boolean }[] = [
  { column: "run", label: "Run" },
  { column: "experiment", label: "Experiment" },
  { column: "attempts", label: "Attempts", numeric: true },
  { column: "duration", label: "Duration", numeric: true },
  { column: "finished", label: "Finished" },
  { column: "target", label: "Target" },
  { column: "id", label: "Run id" },
];

const SKELETON_ROWS = ui.skeleton.regular;

export const WorkspaceRunsTable = ({
  runs,
  loading = false,
  previewedKey,
  onPreview,
  onOpen,
  selection,
  onSelectionChange,
  sort,
  onSortChange,
  columns = DEFAULT_COLUMNS,
  rowActions,
}: WorkspaceRunsTableProps): JSX.Element => {
  const styles = useLayoutStyles();

  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    const built = runs.map((run) => rowOf(run, now));
    return built.sort(
      (left, right) =>
        compare(sortValue(left, sort.column), sortValue(right, sort.column)) * sort.dir ||
        compare(left.label, right.label),
    );
  }, [runs, now, sort]);
  const headers = HEADERS.filter((header) => header.column === "run" || columns.has(header.column));
  const order = useMemo(() => rows.map((row) => row.key), [rows]);
  const select = (index: number, modifiers: { shift: boolean; meta: boolean }): void =>
    onSelectionChange(nextSelection(selection, index, order, modifiers));
  const allSelected = rows.length > 0 && rows.every((row) => selection.selected.has(row.key));
  const someSelected = !allSelected && rows.some((row) => selection.selected.has(row.key));

  const onRowClick = (event: MouseEvent, row: Row, index: number): void => {
    if ((event.target as HTMLElement).closest("button, input, [role=menu]")) return;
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

  const cell = (row: Row, column: Column): JSX.Element | null => {
    if (!columns.has(column)) return null;
    switch (column) {
      case "experiment":
        return (
          <TableCell key={column} className={styles.td}>
            {row.run.experimentName}
          </TableCell>
        );
      case "attempts":
        return (
          <TableCell key={column} className={styles.numeric}>
            {row.attempts > 0 ? row.attempts : ""}
          </TableCell>
        );
      case "duration":
        return (
          <TableCell key={column} className={styles.numeric}>
            {formatDuration(row.seconds)}
          </TableCell>
        );
      case "finished":
        return (
          <TableCell
            key={column}
            className={styles.td}
            title={row.finishedAt === null ? undefined : new Date(row.finishedAt).toLocaleString()}
          >
            {row.finishedAt === null ? "" : formatRelative(new Date(row.finishedAt).toISOString())}
          </TableCell>
        );
      case "target":
        return (
          <TableCell key={column} className={styles.td}>
            {row.target ?? ""}
          </TableCell>
        );
      case "id":
        return (
          <TableCell key={column} className={mergeClasses(styles.td, styles.jobId)}>
            {row.run.id}
          </TableCell>
        );
      default:
        return null;
    }
  };

  const menu = (row: Row): JSX.Element | null =>
    rowActions ? (
      <Menu positioning="below-end">
        <MenuTrigger disableButtonEnhancement>
          <Tooltip content={`Actions for ${row.label}`} relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<MoreHorizontalRegular />}
              className={mergeClasses("runs-row-menu", styles.menuButton)}
            />
          </Tooltip>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={() => rowActions.onOpen(row.run)}>Open run</MenuItem>
            <MenuItem onClick={() => rowActions.onOpenMetrics(row.run)}>Open in Metrics</MenuItem>
            <MenuItem
              disabled={!row.jobId}
              onClick={() => rowActions.onCopyJobId(row.run, row.jobId)}
            >
              Copy job id
            </MenuItem>
            <MenuItem onClick={() => rowActions.onCopyPath(row.run)}>Copy run path</MenuItem>
            <MenuDivider />
            <MenuItem
              disabled={Boolean(rowActions.deleteDeniedReason)}
              title={rowActions.deleteDeniedReason ?? undefined}
              onClick={() => rowActions.onDelete(row.run)}
            >
              Delete run…
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    ) : null;

  return (
    <Table aria-label="Runs" aria-busy={loading || undefined} className={styles.runs}>
      <TableHeader className={styles.thead}>
        <TableRow>
          <TableHeaderCell scope="col" className={mergeClasses(styles.th, styles.check)}>
            <Checkbox
              aria-label={allSelected ? "Deselect all runs" : "Select all runs"}
              checked={allSelected ? true : someSelected ? "mixed" : false}
              disabled={rows.length === 0}
              onChange={() =>
                onSelectionChange({
                  selected: allSelected ? new Set() : new Set(order),
                  anchor: null,
                })
              }
            />
          </TableHeaderCell>
          {headers.map((header) => {
            const active = sort.column === header.column;
            return (
              <TableHeaderCell
                key={header.column}
                scope="col"
                sortable
                sortDirection={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                className={mergeClasses(
                  styles.th,
                  header.column === "run" ? styles.description : styles.wide,
                )}
                button={{
                  className: header.numeric ? styles.numericHeading : undefined,
                  onClick: () =>
                    onSortChange({
                      column: header.column,
                      dir: active
                        ? sort.dir === 1
                          ? -1
                          : 1
                        : header.column === "finished"
                          ? -1
                          : 1,
                    }),
                }}
              >
                {header.label}
              </TableHeaderCell>
            );
          })}
          <TableHeaderCell scope="col" className={mergeClasses(styles.th, styles.menuCell)}>
            <span hidden>Actions</span>
          </TableHeaderCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading && rows.length === 0
          ? Array.from({ length: SKELETON_ROWS }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index} className={styles.tr} aria-hidden>
                <TableCell className={styles.check}>
                  <Skeleton>
                    <SkeletonItem shape="square" size={ui.icon.regular} />
                  </Skeleton>
                </TableCell>
                {headers.map((header) => (
                  <TableCell key={header.column} className={styles.td}>
                    <Skeleton>
                      <SkeletonItem
                        className={styles.skeletonBar}
                        style={{
                          width:
                            header.column === "run"
                              ? `${40 + ((index * 13) % 30)}%`
                              : ui.column.short,
                        }}
                      />
                    </Skeleton>
                  </TableCell>
                ))}
                <TableCell className={styles.menuCell} />
              </TableRow>
            ))
          : rows.map((row, index) => {
              const selected = selection.selected.has(row.key);
              const previewed = previewedKey === row.key;
              const word = STATUS[normalizeStatus(row.status)].word;
              return (
                <TableRow
                  key={row.key}
                  tabIndex={0}
                  aria-selected={selected}
                  aria-label={`${row.label}${row.jobId ? ` ${row.jobId}` : ""} · ${word}`}
                  onClick={(event) => onRowClick(event, row, index)}
                  onDoubleClick={(event) => {
                    if ((event.target as HTMLElement).closest("input, button")) return;
                    onOpen(row.run);
                  }}
                  onKeyDown={(event) => onRowKey(event, row, index)}
                  className={mergeClasses(
                    styles.tr,
                    selected && styles.selected,
                    previewed && styles.previewed,
                  )}
                >
                  <TableCell className={styles.check}>
                    <Checkbox
                      aria-label={`${selected ? "Deselect" : "Select"} ${row.label}`}
                      checked={selected}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() => select(index, { shift: false, meta: true })}
                    />
                  </TableCell>
                  <TableCell className={styles.run}>
                    <span className={styles.runLine}>
                      <StatusIcon status={row.status} />
                      <span className={styles.label} title={row.label}>
                        {row.label}
                      </span>
                      {row.jobId ? <span className={styles.jobId}>{row.jobId}</span> : null}
                    </span>
                  </TableCell>
                  {headers.slice(1).map((header) => cell(row, header.column))}
                  <TableCell className={styles.menuCell}>{menu(row)}</TableCell>
                </TableRow>
              );
            })}
      </TableBody>
    </Table>
  );
};
