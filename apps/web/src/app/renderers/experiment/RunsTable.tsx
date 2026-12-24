/**
 * The table of an experiment's runs. A group row carries its runs' outcomes,
 * median time, value ranges and first start, and opens and closes them.
 */

import {
  Button,
  Checkbox,
  Link,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
} from "@fluentui/react-components";
import { MoreHorizontalRegular } from "@fluentui/react-icons";
import { Fragment, type JSX, type MouseEvent } from "react";
import { countsOf, Muted, StatusCounts } from "@/app/components/entity/view";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import type { RunColumn } from "@/app/renderers/experiment/runsTableModel";
import { GroupTitle, useTableParts } from "@/app/renderers/experiment/TableParts";
import { percentText } from "@/app/renderers/run/taskProgress";
import { statusWord } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  check: { width: ui.row.medium, paddingInline: 0 },
  actions: { width: ui.row.medium, paddingInline: 0 },
  // The ⋯ of a row shows with the row; it stays reachable by keyboard.
  row: {
    "& [data-row-menu]": { opacity: 0 },
    "&:hover [data-row-menu]": { opacity: 1 },
    "&:focus-within [data-row-menu]": { opacity: 1 },
    '& [data-row-menu][aria-expanded="true"]': { opacity: 1 },
  },
});

export interface RunsSort {
  /** "run", or a column id. */
  id: string;
  desc: boolean;
}

export interface RunsGroupRows {
  /** Null for the one list of an ungrouped table. */
  title: string | null;
  facts: RunFacts[];
  open: boolean;
}

export interface RunAction {
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}

export interface RunsTableProps {
  groups: readonly RunsGroupRows[];
  columns: readonly RunColumn[];
  names: ReadonlyMap<string, string>;
  /** Run id → fraction done, for runs that report it. */
  progress: ReadonlyMap<string, { fraction: number }>;
  sort: RunsSort;
  onSort: (sort: RunsSort) => void;
  selected: ReadonlySet<string>;
  onSelect: (ids: readonly string[], selected: boolean) => void;
  onToggleGroup: (title: string) => void;
  onRowClick: (fact: RunFacts, event: MouseEvent) => void;
  onOpen: (fact: RunFacts) => void;
  /** The run the Preview shows. */
  previewed?: string | null;
  actionsOf: (fact: RunFacts) => RunAction[];
}

const checkedOf = (
  facts: readonly RunFacts[],
  selected: ReadonlySet<string>,
): boolean | "mixed" => {
  const count = facts.filter((fact) => selected.has(fact.id)).length;
  return count === 0 ? false : count === facts.length ? true : "mixed";
};

/** Focus the next or previous run, passing group rows. */
const stepRow = (from: HTMLElement, down: boolean): void => {
  let row = down ? from.nextElementSibling : from.previousElementSibling;
  while (row && !row.hasAttribute("tabindex"))
    row = down ? row.nextElementSibling : row.previousElementSibling;
  if (row instanceof HTMLElement) row.focus();
};

const RunMenu = ({ name, actions }: { name: string; actions: RunAction[] }): JSX.Element => (
  <Menu>
    <MenuTrigger disableButtonEnhancement>
      <Tooltip content={`Actions for ${name}`} relationship="label">
        <Button appearance="subtle" size="small" data-row-menu icon={<MoreHorizontalRegular />} />
      </Tooltip>
    </MenuTrigger>
    <MenuPopover>
      <MenuList>
        {actions.map(({ label, disabled, onSelect }) => (
          <MenuItem key={label} disabled={disabled} onClick={onSelect}>
            {label}
          </MenuItem>
        ))}
      </MenuList>
    </MenuPopover>
  </Menu>
);

const RunRow = ({
  fact,
  nested,
  ...table
}: { fact: RunFacts; nested: boolean } & RunsTableProps): JSX.Element => {
  const parts = useTableParts();
  const styles = useStyles();
  const name = table.names.get(fact.id) ?? fact.label;
  const picked = table.selected.has(fact.id);
  const done = table.progress.get(fact.id);
  return (
    <TableRow
      appearance={picked ? "brand" : table.previewed === fact.id ? "neutral" : "none"}
      className={mergeClasses(parts.row, styles.row)}
      aria-selected={picked}
      tabIndex={0}
      onClick={(event) => table.onRowClick(fact, event)}
      onDoubleClick={() => table.onOpen(fact)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") table.onOpen(fact);
        if (event.key === " ") {
          event.preventDefault();
          table.onSelect([fact.id], !picked);
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          stepRow(event.currentTarget, event.key === "ArrowDown");
        }
      }}
    >
      <TableCell className={styles.check} onClick={(event) => event.stopPropagation()}>
        <Checkbox
          aria-label={`Select ${name}`}
          checked={picked}
          onChange={(_, data) => table.onSelect([fact.id], data.checked === true)}
        />
      </TableCell>
      <TableCell className={mergeClasses(parts.cell, nested && parts.nested)}>
        <Link
          as="button"
          appearance="subtle"
          onClick={(event) => {
            event.stopPropagation();
            table.onOpen(fact);
          }}
        >
          {name}
        </Link>
      </TableCell>
      <TableCell className={parts.cell}>
        <span className={parts.inline}>
          <StatusIcon status={fact.status} />
          {fact.status !== "succeeded" && (
            <Muted>
              {fact.status === "none" ? "Not started" : statusWord(fact.status)}
              {done ? ` ${percentText(done.fraction)}` : ""}
            </Muted>
          )}
        </span>
      </TableCell>
      {table.columns.map((column) => (
        <TableCell key={column.id} className={column.numeric ? parts.number : parts.cell}>
          {column.text(fact)}
        </TableCell>
      ))}
      <TableCell className={styles.actions} onClick={(event) => event.stopPropagation()}>
        <RunMenu name={name} actions={table.actionsOf(fact)} />
      </TableCell>
    </TableRow>
  );
};

const GroupRow = ({
  title,
  group,
  ...table
}: { title: string; group: RunsGroupRows } & RunsTableProps): JSX.Element => {
  const parts = useTableParts();
  const styles = useStyles();
  const { facts, open } = group;
  return (
    <TableRow>
      <TableCell className={styles.check}>
        <Checkbox
          aria-label={`Select ${title}`}
          checked={checkedOf(facts, table.selected)}
          onChange={(_, data) =>
            table.onSelect(
              facts.map((fact) => fact.id),
              data.checked === true,
            )
          }
        />
      </TableCell>
      <TableCell className={parts.cell}>
        <GroupTitle
          title={title}
          note={`${facts.length} ${facts.length === 1 ? "run" : "runs"}`}
          open={open}
          onToggle={() => table.onToggleGroup(title)}
        />
      </TableCell>
      <TableCell className={parts.cell}>
        <StatusCounts counts={countsOf(facts.map((fact) => fact.status))} />
      </TableCell>
      {table.columns.map((column) => (
        <TableCell key={column.id} className={column.numeric ? parts.number : parts.cell}>
          <Muted>{column.summary?.(facts) ?? ""}</Muted>
        </TableCell>
      ))}
      <TableCell className={styles.actions} />
    </TableRow>
  );
};

export const RunsTable = (table: RunsTableProps): JSX.Element => {
  const parts = useTableParts();
  const styles = useStyles();
  const { groups, columns, sort } = table;
  const all = groups.flatMap((group) => group.facts);
  const sortable = (id: string, numeric: boolean) => ({
    sortDirection:
      sort.id === id ? (sort.desc ? ("descending" as const) : ("ascending" as const)) : undefined,
    button: numeric ? { className: parts.numberHead } : undefined,
    onClick: () => table.onSort({ id, desc: sort.id === id ? !sort.desc : numeric }),
  });
  return (
    <div className={parts.scroll}>
      <Table size="small" sortable className={parts.table} aria-label="Runs">
        <TableHeader className={parts.header}>
          <TableRow>
            <TableHeaderCell sortable={false} className={styles.check}>
              <Checkbox
                aria-label="Select every run shown"
                checked={checkedOf(all, table.selected)}
                onChange={(_, data) =>
                  table.onSelect(
                    all.map((fact) => fact.id),
                    data.checked === true,
                  )
                }
              />
            </TableHeaderCell>
            <TableHeaderCell className={parts.head} {...sortable("run", false)}>
              Run
            </TableHeaderCell>
            <TableHeaderCell sortable={false} className={parts.head}>
              Status
            </TableHeaderCell>
            {columns.map((column) => (
              <TableHeaderCell
                key={column.id}
                className={parts.head}
                {...sortable(column.id, column.numeric)}
              >
                {column.label}
              </TableHeaderCell>
            ))}
            <TableHeaderCell sortable={false} className={styles.actions} aria-label="Actions" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => (
            <Fragment key={group.title ?? "all"}>
              {group.title !== null && <GroupRow title={group.title} group={group} {...table} />}
              {group.open &&
                group.facts.map((fact) => (
                  <RunRow key={fact.id} fact={fact} nested={group.title !== null} {...table} />
                ))}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
