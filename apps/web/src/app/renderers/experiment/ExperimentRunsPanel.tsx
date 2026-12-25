import { ui } from "@/lib/ui-tokens";
/**
 * Experiment · Runs (Figma 211:5917): a filter (`kind:train-monitor
 * system:peo_dp25_n4`), status checkboxes with counts, Kind and System menus,
 * then one row per run — Run · Job · Attempts · Duration · the headline metric
 * · Finished — with a ⋯ menu. Ticking rows swaps in the selection bar, whose
 * "Compare N in Metrics" opens the Metrics tab comparing them. A row click
 * previews the run; a double click opens it. Filters live in the URL.
 */

import {
  Button,
  Checkbox,
  Dropdown,
  Input,
  Menu,
  MenuButton,
  MenuItem,
  MenuItemCheckbox,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Option,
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
import { MoreHorizontalRegular, SearchRegular } from "@fluentui/react-icons";
import { type JSX, type MouseEvent, useMemo, useState } from "react";
import { EmptyState } from "@/app/components/entity";
import { useExperimentLayout } from "@/app/renderers/experiment/experimentLayout";
import { headlineKey, latestValue } from "@/app/renderers/experiment/experimentMetricsModel";
import {
  naturalCompare,
  orderFacts,
  type RunFacts,
  runsToRead,
  type SortKey,
} from "@/app/renderers/experiment/runFacts";
import { MAX_SERIES_RUNS, useRunSeries } from "@/app/renderers/experiment/useRunSeries";
import { type MultiSelectState, nextSelection } from "@/app/runs/nextSelection";
import { filterRuns } from "@/app/runs/runsFilter";
import { SelectionActions } from "@/app/runs/SelectionActions";
import { RUN_STATUSES, statusWord } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration, formatMetricTitle, formatRelative, formatValue } from "@/lib/format";

const useStyles = makeStyles({
  controls: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  filterLine: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM },
  filter: { width: `min(${ui.measure.content}, 100%)` },
  facets: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXS,
  },
  facetLabel: { fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold },
  facet: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  divider: {
    width: ui.marker.hairline,
    height: ui.glyph.large,
    backgroundColor: tokens.colorNeutralStroke2,
    marginInline: tokens.spacingHorizontalS,
  },
  menu: { minWidth: ui.column.value },
  selection: {
    paddingBlock: tokens.spacingVerticalS,
    paddingInline: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
  },
  table: { tableLayout: "auto", width: "100%" },
  head: { fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold },
  check: { width: ui.row.regular, paddingInline: "0" },
  glyph: { width: ui.row.compact, paddingInline: "0" },
  number: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  numberHead: { "& > button, & > div": { justifyContent: "flex-end" } },
  actions: { width: ui.row.large, paddingInline: "0" },
  row: {
    cursor: "default",
    ":focus": {
      outlineStyle: "solid",
      outlineWidth: ui.marker.rule,
      outlineOffset: `calc(-1 * ${ui.marker.rule})`,
      outlineColor: tokens.colorStrokeFocus2,
    },
  },
  picked: { backgroundColor: tokens.colorNeutralBackground1Selected },
  groupRow: {
    ...shorthands.borderBottom(ui.marker.hairline, "solid", tokens.colorNeutralStroke2),
    fontWeight: tokens.fontWeightSemibold,
  },
});

export interface RunsNarrowing {
  filter: string;
  statuses: readonly string[];
  kind: string | null;
  system: string | null;
  group: string | null;
}

export interface ExperimentRunsProps {
  runs: readonly RunSummary[];
  facts: readonly RunFacts[];
  narrowing: RunsNarrowing;
  onNarrowingChange: (next: Partial<RunsNarrowing>) => void;
  experimentName: (experimentId: string) => string;
  onPreview: (run: RunSummary) => void;
  onOpen: (run: RunSummary) => void;
  /** The run's own Metrics tab. */
  onOpenMetrics: (run: RunSummary) => void;
}

const BASE_COLUMNS = ["job", "attempts", "duration", "metric", "finished"] as const;
type BaseColumn = (typeof BASE_COLUMNS)[number];
const COLUMN_LABEL: Record<BaseColumn, string> = {
  job: "Job",
  attempts: "Attempts",
  duration: "Duration",
  metric: "Headline metric",
  finished: "Finished",
};

const copy = async (text: string, what: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copied ${what}`);
  } catch {
    toast.error("Could not copy.", "The browser refused the clipboard.");
  }
};

const paramText = (value: unknown): string =>
  value === null || value === undefined ? "" : typeof value === "string" ? value : String(value);

export const ExperimentRuns = ({
  runs,
  facts,
  narrowing,
  onNarrowingChange,
  experimentName,
  onPreview,
  onOpen,
  onOpenMetrics,
}: ExperimentRunsProps): JSX.Element => {
  const layout = useExperimentLayout();
  const styles = useStyles();
  const now = Date.now();
  const [draft, setDraft] = useState(narrowing.filter);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "finished",
    desc: true,
  });
  const [selection, setSelection] = useState<MultiSelectState>({
    selected: new Set(),
    anchor: null,
  });
  const [columns, setColumns] = useState<readonly string[]>(BASE_COLUMNS);

  const runById = useMemo(() => new Map(runs.map((run) => [run.id, run])), [runs]);

  const kinds = useMemo(
    () =>
      [...new Set(facts.map((fact) => fact.kind).filter((k): k is string => Boolean(k)))].sort(
        naturalCompare,
      ),
    [facts],
  );
  const systems = useMemo(
    () =>
      [...new Set(facts.map((fact) => fact.system).filter((s): s is string => Boolean(s)))].sort(
        naturalCompare,
      ),
    [facts],
  );
  const paramKeys = useMemo(
    () =>
      [...new Set(facts.flatMap((fact) => Object.keys(fact.run.parameters ?? {})))].sort(
        naturalCompare,
      ),
    [facts],
  );

  // Text first, then the menus; the status counts are of what the rest leaves.
  const narrowed = useMemo(() => {
    const byText = new Set(
      filterRuns(
        facts.map((fact) => ({
          id: fact.id,
          title: `${fact.label} ${fact.jobId}`,
          status: fact.status,
          parameters: fact.run.parameters ?? {},
        })),
        narrowing.filter,
      ).map((row) => row.id),
    );
    return facts.filter(
      (fact) =>
        byText.has(fact.id) &&
        (!narrowing.kind || fact.kind === narrowing.kind) &&
        (!narrowing.system || fact.system === narrowing.system),
    );
  }, [facts, narrowing.filter, narrowing.kind, narrowing.system]);
  const statusCounts = RUN_STATUSES.map((status) => ({
    status,
    count: narrowed.filter((fact) => fact.status === status).length,
  })).filter((entry) => entry.count > 0 || narrowing.statuses.includes(entry.status));
  const shown = narrowed.filter(
    (fact) => narrowing.statuses.length === 0 || narrowing.statuses.includes(fact.status),
  );

  // The headline column reads what is on screen first: a run filtered out,
  // or past the read limit, costs no download.
  const readIds = useMemo(() => runsToRead(shown, sort, MAX_SERIES_RUNS), [shown, sort]);
  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const sources = useMemo(
    () =>
      readIds.flatMap((id) => {
        const run = runById.get(id);
        return run ? [{ run, label: run.id, color: "" }] : [];
      }),
    [readIds, runById],
  );
  const series = useRunSeries(sources, sources.length > 0);
  const seriesOf = useMemo(() => new Map(series.runs.map((run) => [run.id, run])), [series.runs]);
  const metric = useMemo(() => headlineKey(series.runs), [series.runs]);
  const metricUnit = metric
    ? (series.runs.map((run) => run.units?.get(metric)).find(Boolean) ?? null)
    : null;

  const metricOf = (fact: RunFacts): number | null =>
    metric ? latestValue(seriesOf.get(fact.id), metric) : null;
  const sorted = useMemo(
    () =>
      orderFacts(shown, sort.key, sort.desc, (fact) =>
        metric ? latestValue(seriesOf.get(fact.id), metric) : null,
      ),
    [shown, sort, metric, seriesOf],
  );

  const grouped = useMemo(() => {
    if (!narrowing.group) return [{ value: null as string | null, rows: sorted }];
    const groups = new Map<string, RunFacts[]>();
    for (const fact of sorted) {
      const value = paramText(fact.run.parameters?.[narrowing.group]) || "not set";
      groups.set(value, [...(groups.get(value) ?? []), fact]);
    }
    return [...groups.keys()]
      .sort(naturalCompare)
      .map((value) => ({ value: value as string | null, rows: groups.get(value) ?? [] }));
  }, [sorted, narrowing.group]);
  const orderedIds = grouped.flatMap((entry) => entry.rows.map((fact) => fact.id));

  const picked = facts.filter((fact) => selection.selected.has(fact.id));
  const allShownPicked = shown.length > 0 && shown.every((fact) => selection.selected.has(fact.id));
  const someShownPicked = shown.some((fact) => selection.selected.has(fact.id));

  const headerCell = (key: SortKey, label: string, numeric = false): JSX.Element => (
    <TableHeaderCell
      className={mergeClasses(styles.head, numeric && styles.numberHead)}
      sortDirection={sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined}
      onClick={() =>
        setSort((current) => ({
          key,
          desc: current.key === key ? !current.desc : key === "finished" || numeric,
        }))
      }
    >
      {label}
    </TableHeaderCell>
  );

  const shows = (column: string): boolean => columns.includes(column);
  const extraParams = columns.filter((column) => !BASE_COLUMNS.includes(column as BaseColumn));
  const metricTitle = metric ? formatMetricTitle(metric, metricUnit) : "";

  const clickRow = (fact: RunFacts, event: MouseEvent): void => {
    const run = runById.get(fact.id);
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      setSelection((current) =>
        nextSelection(current, orderedIds.indexOf(fact.id), orderedIds, {
          shift: event.shiftKey,
          meta: event.metaKey || event.ctrlKey,
        }),
      );
      return;
    }
    if (run) onPreview(run);
  };

  if (facts.length === 0) {
    return (
      <div className={layout.page}>
        <EmptyState title="No runs" density="compact" />
      </div>
    );
  }

  return (
    <div className={layout.page}>
      <div className={layout.stack}>
        <div className={styles.controls}>
          <div className={styles.filterLine}>
            <Input
              appearance="underline"
              type="search"
              className={styles.filter}
              contentBefore={<SearchRegular aria-hidden />}
              placeholder="Filter runs, e.g. kind:train-monitor system:peo_dp25_n4"
              aria-label="Filter runs"
              value={draft}
              onChange={(_, data) => setDraft(data.value)}
              onBlur={() => onNarrowingChange({ filter: draft.trim() })}
              onKeyDown={(event) => {
                if (event.key === "Enter") onNarrowingChange({ filter: draft.trim() });
              }}
            />
            <span className={layout.spacer} />
            <Menu
              checkedValues={{ columns: [...columns] }}
              onCheckedValueChange={(_, data) => setColumns(data.checkedItems)}
            >
              <MenuTrigger disableButtonEnhancement>
                <Button size="small">Columns</Button>
              </MenuTrigger>
              <MenuPopover>
                <MenuList>
                  {BASE_COLUMNS.map((column) => (
                    <MenuItemCheckbox key={column} name="columns" value={column}>
                      {column === "metric" && metricTitle ? metricTitle : COLUMN_LABEL[column]}
                    </MenuItemCheckbox>
                  ))}
                  {paramKeys.map((key) => (
                    <MenuItemCheckbox key={key} name="columns" value={key}>
                      {key}
                    </MenuItemCheckbox>
                  ))}
                </MenuList>
              </MenuPopover>
            </Menu>
          </div>
          <div className={styles.facets}>
            <span className={styles.facetLabel}>Status</span>
            {statusCounts.map(({ status, count }) => (
              <Checkbox
                key={status}
                checked={narrowing.statuses.includes(status)}
                onChange={(_, data) =>
                  onNarrowingChange({
                    statuses: data.checked
                      ? [...narrowing.statuses, status]
                      : narrowing.statuses.filter((item) => item !== status),
                  })
                }
                label={
                  <span className={styles.facet}>
                    <StatusIcon status={status} count={count} />
                    {statusWord(status)}
                    <span className={layout.caption}>{count}</span>
                  </span>
                }
              />
            ))}
            <span aria-hidden className={styles.divider} />
            {kinds.length > 1 ? (
              <Dropdown
                appearance="underline"
                size="small"
                className={styles.menu}
                aria-label="Kind"
                value={`Kind: ${narrowing.kind ?? "all"}`}
                selectedOptions={[narrowing.kind ?? ""]}
                onOptionSelect={(_, data) => onNarrowingChange({ kind: data.optionValue || null })}
              >
                <Option value="" text="Kind: all">
                  all
                </Option>
                {kinds.map((kind) => (
                  <Option key={kind} value={kind}>
                    {kind}
                  </Option>
                ))}
              </Dropdown>
            ) : null}
            {systems.length > 1 ? (
              <Dropdown
                appearance="underline"
                size="small"
                className={styles.menu}
                aria-label="System"
                value={`System: ${narrowing.system ?? "all"}`}
                selectedOptions={[narrowing.system ?? ""]}
                onOptionSelect={(_, data) =>
                  onNarrowingChange({ system: data.optionValue || null })
                }
              >
                <Option value="" text="System: all">
                  all
                </Option>
                {systems.map((system) => (
                  <Option key={system} value={system}>
                    {system}
                  </Option>
                ))}
              </Dropdown>
            ) : null}
          </div>
        </div>

        {picked.length > 0 ? (
          <div className={styles.selection}>
            <SelectionActions
              runs={picked.map((fact) => fact.run)}
              experimentName={experimentName}
              onClear={() => setSelection({ selected: new Set(), anchor: null })}
            />
          </div>
        ) : null}

        {shown.length === 0 ? (
          <EmptyState title="No run matches these filters" density="compact" />
        ) : (
          <Table size="small" className={styles.table} aria-label="Runs">
            <TableHeader>
              <TableRow>
                <TableHeaderCell className={styles.check}>
                  <Checkbox
                    aria-label="Select every run shown"
                    checked={allShownPicked ? true : someShownPicked ? "mixed" : false}
                    onChange={(_, data) =>
                      setSelection({
                        selected:
                          data.checked === true ? new Set(shown.map((fact) => fact.id)) : new Set(),
                        anchor: null,
                      })
                    }
                  />
                </TableHeaderCell>
                <TableHeaderCell className={styles.glyph} aria-label="Status" />
                {headerCell("run", "Run")}
                {shows("job") ? headerCell("job", "Job") : null}
                {extraParams.map((key) => (
                  <TableHeaderCell key={key} className={styles.head}>
                    {key}
                  </TableHeaderCell>
                ))}
                {shows("attempts") ? headerCell("attempts", "Attempts", true) : null}
                {shows("duration") ? headerCell("duration", "Duration", true) : null}
                {shows("metric") && metric ? headerCell("metric", metricTitle, true) : null}
                {shows("finished") ? headerCell("finished", "Finished", true) : null}
                <TableHeaderCell className={styles.actions} aria-label="Actions" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {grouped.map((entry) => (
                <Group
                  key={entry.value ?? "all"}
                  title={
                    entry.value !== null && narrowing.group
                      ? `${narrowing.group} = ${entry.value} · ${entry.rows.length}`
                      : null
                  }
                  span={7 + extraParams.length}
                >
                  {entry.rows.map((fact) => {
                    const run = runById.get(fact.id);
                    const value = metricOf(fact);
                    const isPicked = selection.selected.has(fact.id);
                    return (
                      <TableRow
                        key={fact.id}
                        className={mergeClasses(styles.row, isPicked && styles.picked)}
                        aria-selected={isPicked}
                        tabIndex={0}
                        onClick={(event) => clickRow(fact, event)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget || !run) return;
                          if (event.key === "Enter") onPreview(run);
                        }}
                        onDoubleClick={() => run && onOpen(run)}
                      >
                        <TableCell
                          className={styles.check}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Checkbox
                            aria-label={`Select ${fact.label}${fact.jobId ? ` ${fact.jobId}` : ""}`}
                            checked={isPicked}
                            onChange={(_, data) =>
                              setSelection((current) => {
                                const selected = new Set(current.selected);
                                if (data.checked) selected.add(fact.id);
                                else selected.delete(fact.id);
                                return { selected, anchor: orderedIds.indexOf(fact.id) };
                              })
                            }
                          />
                        </TableCell>
                        <TableCell className={styles.glyph}>
                          <StatusIcon status={fact.status} />
                        </TableCell>
                        <TableCell>{fact.label}</TableCell>
                        {shows("job") ? (
                          <TableCell>
                            <span className={layout.job}>{fact.jobId}</span>
                          </TableCell>
                        ) : null}
                        {extraParams.map((key) => (
                          <TableCell key={key} className={layout.mono}>
                            {paramText(fact.run.parameters?.[key])}
                          </TableCell>
                        ))}
                        {shows("attempts") ? (
                          <TableCell className={styles.number}>{fact.attempts}</TableCell>
                        ) : null}
                        {shows("duration") ? (
                          <TableCell className={styles.number}>
                            {formatDuration(fact.seconds)}
                          </TableCell>
                        ) : null}
                        {shows("metric") && metric ? (
                          <TableCell
                            className={styles.number}
                            title={
                              readSet.has(fact.id)
                                ? undefined
                                : `Not read: the first ${MAX_SERIES_RUNS} runs shown are. Filter or sort to bring this run up.`
                            }
                          >
                            {value !== null ? formatValue(value) : readSet.has(fact.id) ? "" : "–"}
                          </TableCell>
                        ) : null}
                        {shows("finished") ? (
                          <TableCell className={styles.number}>
                            {fact.finished !== null ? formatRelative(fact.finished, now) : ""}
                          </TableCell>
                        ) : null}
                        <TableCell
                          className={styles.actions}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Menu>
                            <Tooltip content={`Actions for ${fact.label}`} relationship="label">
                              <MenuTrigger disableButtonEnhancement>
                                <MenuButton
                                  appearance="subtle"
                                  size="small"
                                  icon={<MoreHorizontalRegular />}
                                  menuIcon={null}
                                />
                              </MenuTrigger>
                            </Tooltip>
                            <MenuPopover>
                              <MenuList>
                                <MenuItem onClick={() => run && onOpen(run)}>Open run</MenuItem>
                                <MenuItem onClick={() => run && onOpenMetrics(run)}>
                                  Open in Metrics
                                </MenuItem>
                                <MenuItem
                                  disabled={!fact.jobId}
                                  onClick={() => void copy(fact.jobId, "job id")}
                                >
                                  Copy job id
                                </MenuItem>
                                <MenuItem
                                  disabled={!run?.path}
                                  onClick={() => run && void copy(run.path, "run path")}
                                >
                                  Copy run path
                                </MenuItem>
                              </MenuList>
                            </MenuPopover>
                          </Menu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </Group>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
};

const Group = ({
  title,
  span,
  children,
}: {
  title: string | null;
  span: number;
  children: JSX.Element[];
}): JSX.Element => {
  const styles = useStyles();
  return (
    <>
      {title ? (
        <TableRow className={styles.groupRow}>
          <TableCell colSpan={span}>{title}</TableCell>
        </TableRow>
      ) : null}
      {children}
    </>
  );
};
