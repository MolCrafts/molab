/**
 * The toolbar of the Runs table: what narrows it, or, once runs are ticked,
 * what can be done with them. Grouping and columns stay in both.
 */

import {
  Button,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItemCheckbox,
  MenuList,
  MenuPopover,
  MenuTrigger,
  SearchBox,
  Tooltip,
} from "@fluentui/react-components";
import {
  ArrowClockwiseRegular,
  ArrowDownloadRegular,
  CheckmarkRegular,
  ColumnTripleEditRegular,
  CopyRegular,
  DataTrendingRegular,
  DeleteRegular,
  DismissRegular,
  type FluentIcon,
} from "@fluentui/react-icons";
import { Fragment, type JSX, useState } from "react";
import {
  BarDivider,
  BarGroup,
  BarPick,
  IconAction,
  type StatusCount,
} from "@/app/components/entity/view";
import type { RunColumn } from "@/app/renderers/experiment/runsTableModel";
import { StatusToggles } from "@/app/renderers/experiment/StatusToggles";

export interface RunsNarrowing {
  filter: string;
  statuses: readonly string[];
  kind: string | null;
  system: string | null;
  /** The parameter runs are grouped by; "none" keeps one list, null leaves it to the table. */
  group: string | null;
}

/** The `group` that keeps one list where the table would group by itself. */
export const NO_GROUP = "none";

const ANY = "";

/** The filter text of a runs table; it applies on Enter and on leaving the box. */
export const RunsSearch = ({
  filter,
  onChange,
}: {
  filter: string;
  onChange: (filter: string) => void;
}): JSX.Element => {
  const [draft, setDraft] = useState(filter);
  const commit = (text: string): void => {
    if (text.trim() !== filter) onChange(text.trim());
  };
  return (
    <Tooltip
      content="A word in the name, status:failed, key:value or key>1"
      relationship="description"
    >
      <SearchBox
        size="small"
        appearance="underline"
        placeholder="Filter runs"
        aria-label="Filter runs"
        value={draft}
        onChange={(_, data) => {
          setDraft(data.value);
          if (!data.value) commit("");
        }}
        onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(draft);
        }}
      />
    </Tooltip>
  );
};

export const RunsFilters = ({
  narrowing,
  counts,
  kinds,
  systems,
  onChange,
}: {
  narrowing: RunsNarrowing;
  counts: readonly StatusCount[];
  kinds: readonly string[];
  systems: readonly string[];
  onChange: (next: Partial<RunsNarrowing>) => void;
}): JSX.Element => {
  const pick = (label: string, field: "kind" | "system", values: readonly string[]) =>
    values.length > 1 && (
      <BarPick
        label={label}
        value={narrowing[field] ?? ANY}
        options={[
          { value: ANY, label: "All" },
          ...values.map((value) => ({ value, label: value })),
        ]}
        onChange={(value) => onChange({ [field]: value || null })}
      />
    );
  return (
    <>
      <RunsSearch filter={narrowing.filter} onChange={(filter) => onChange({ filter })} />
      <StatusToggles
        counts={counts}
        picked={narrowing.statuses}
        onChange={(statuses) => onChange({ statuses })}
      />
      {pick("Kind", "kind", kinds)}
      {pick("System", "system", systems)}
    </>
  );
};

/** Grouping, columns and Export, at the right edge of either bar. */
export const RunsView = ({
  group,
  groups,
  onGroup,
  columns,
  shown,
  onColumns,
  onExport,
}: {
  group: string | null;
  groups: readonly string[];
  onGroup: (group: string) => void;
  columns: readonly RunColumn[];
  shown: readonly string[];
  onColumns: (shown: string[]) => void;
  onExport?: () => void;
}): JSX.Element => {
  const parameters = columns.filter((column) => column.id.startsWith("param:"));
  const metrics = columns.filter((column) => column.id.startsWith("metric:"));
  const own = columns.filter((column) => !parameters.includes(column) && !metrics.includes(column));
  const sections = [
    { title: "Run", items: own },
    { title: "Metrics", items: metrics },
    { title: "Parameters", items: parameters },
  ].filter((section) => section.items.length > 0);
  return (
    <>
      {groups.length > 0 && (
        <BarPick
          label="Group by"
          value={group ?? NO_GROUP}
          options={[
            { value: NO_GROUP, label: "None" },
            ...groups.map((key) => ({ value: key, label: key })),
          ]}
          onChange={onGroup}
        />
      )}
      <BarGroup>
        <Menu
          checkedValues={{ columns: [...shown] }}
          onCheckedValueChange={(_, data) => onColumns(data.checkedItems)}
        >
          <MenuTrigger disableButtonEnhancement>
            <Button size="small" appearance="subtle" icon={<ColumnTripleEditRegular />}>
              Columns
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {sections.map(({ title, items }, index) => (
                <Fragment key={title}>
                  {index > 0 && <MenuDivider />}
                  <MenuGroup>
                    <MenuGroupHeader>{title}</MenuGroupHeader>
                    {items.map((column) => (
                      <MenuItemCheckbox key={column.id} name="columns" value={column.id}>
                        {column.label}
                      </MenuItemCheckbox>
                    ))}
                  </MenuGroup>
                </Fragment>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
        {onExport && <IconAction label="Export" icon={ArrowDownloadRegular} onClick={onExport} />}
      </BarGroup>
    </>
  );
};

/** What to do with the ticked runs. */
export const RunsSelection = ({
  count,
  attentionCount,
  busy,
  writeDeniedReason,
  metricsDeniedReason,
  onClear,
  onOpenMetrics,
  onRerun,
  onResolve,
  onCopyNames,
  onDelete,
}: {
  count: number;
  /** Ticked runs that still need attention. */
  attentionCount: number;
  busy: boolean;
  writeDeniedReason?: string | null;
  /** Why these runs cannot open in one Metrics view. */
  metricsDeniedReason?: string | null;
  onClear: () => void;
  onOpenMetrics: () => void;
  onRerun: () => void;
  onResolve: () => void;
  onCopyNames: () => void;
  onDelete: () => void;
}): JSX.Element => {
  const action = (
    label: string,
    Icon: FluentIcon,
    onClick: () => void,
    deniedReason?: string | null,
  ) => (
    <Button
      size="small"
      appearance="subtle"
      icon={<Icon />}
      disabled={deniedReason !== undefined && (busy || Boolean(deniedReason))}
      title={deniedReason ?? undefined}
      onClick={onClick}
    >
      {label}
    </Button>
  );
  // Null, not undefined: a write waits for the one before it.
  const denied = writeDeniedReason ?? null;
  return (
    <>
      <Tooltip content="Clear selection" relationship="description">
        <Button size="small" appearance="subtle" icon={<DismissRegular />} onClick={onClear}>
          {`${count} selected`}
        </Button>
      </Tooltip>
      <BarDivider />
      <BarGroup>
        {action(
          "Open in Metrics",
          DataTrendingRegular,
          onOpenMetrics,
          metricsDeniedReason ?? undefined,
        )}
        {action("Rerun", ArrowClockwiseRegular, onRerun, denied)}
        {attentionCount > 0 && action("Mark resolved", CheckmarkRegular, onResolve, denied)}
        {action("Copy names", CopyRegular, onCopyNames)}
        {action("Delete", DeleteRegular, onDelete, denied)}
      </BarGroup>
    </>
  );
};
