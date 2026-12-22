/**
 * The workspace Runs page (Figma "Runs" 207:2187): a filter field with the
 * run count and the Columns menu, the selection bar when runs are ticked,
 * then one table of every run. The side bar is the filter view
 * (`RunsFacetPanel`); its picks show in the field as chips and the field takes
 * the same tokens as an experiment's Runs (`status:` `project:` `target:`
 * `finished:` become picks, anything else filters by label, parameters,
 * project or experiment). The breadcrumb names the page; there is no title row.
 */
import {
  Button,
  Input,
  Menu,
  MenuItemCheckbox,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ChevronDownRegular,
  DismissRegular,
  FilterRegular,
  VideoClipRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { runsApi } from "@/api";
import { apiErrorMessage, isSoftRemoteWait } from "@/api/errors";
import { usePermissions } from "@/app/auth";
import { EntityPage } from "@/app/components/entity";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { runPath } from "@/app/entities/paths";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { runLabel } from "@/app/runs/runTitle";
import { SelectionActions } from "@/app/runs/SelectionActions";
import { CHART_GROUPS } from "@/app/status/vocabulary";
import type { WorkspaceSnapshot } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { buildRunLabel } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { applyFilters } from "./aggregates";
import {
  type ArrayFilterKey,
  absorbFacetTokens,
  parseFilterParams,
  setFinished,
  toggleArrayFilter,
  writeFilterParams,
} from "./filterParams";
import type { WorkspaceRunRow, WorkspaceRunsFilters } from "./types";
import type { MultiSelectState } from "./useRunMultiSelect";
import { useWorkspaceRuns } from "./useWorkspaceRuns";
import {
  type Column,
  DEFAULT_COLUMNS,
  DEFAULT_RUNS_SORT,
  OPTIONAL_COLUMNS,
  type RunsSort,
  SORTABLE_COLUMNS,
  WorkspaceRunsTable,
  workspaceRunKey,
} from "./WorkspaceRunsTable";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalL,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    minHeight: ui.row.regular,
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  selectionRow: {
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingBlock: tokens.spacingVerticalXS,
  },
  filterField: {
    flex: "1",
    minWidth: "0",
    flexWrap: "wrap",
  },
  activeFilter: {
    borderBottomColor: tokens.colorBrandStroke1,
  },
  filterIcon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    flexShrink: "0",
    color: tokens.colorNeutralForeground3,
  },
  chips: {
    maxWidth: "100%",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXS,
  },
  chip: {
    display: "inline-flex",
    height: ui.row.compact,
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
    paddingLeft: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  chipRemove: {
    minWidth: ui.row.compact,
    width: ui.row.compact,
    height: ui.row.compact,
    padding: "0",
    color: tokens.colorNeutralForeground3,
  },
  chipIcon: { width: ui.glyph.tiny, height: ui.glyph.tiny },
  filterInput: {
    minWidth: ui.column.value,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    "&::placeholder": { color: tokens.colorNeutralForeground3 },
  },
  caption: {
    flexShrink: "0",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground3,
  },
  errorRow: { paddingInline: tokens.spacingHorizontalXXL },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalXXL,
  },
});

interface RunsPageProps {
  snapshot: WorkspaceSnapshot;
}

const EMPTY_SELECTION: MultiSelectState = { selected: new Set<string>(), anchor: null };

const COLUMNS_KEY = "molab.runs.columns";

const readColumns = (): Set<Column> => {
  try {
    const raw = window.localStorage.getItem(COLUMNS_KEY);
    if (!raw) return new Set(DEFAULT_COLUMNS);
    const picked = JSON.parse(raw) as unknown;
    if (!Array.isArray(picked)) return new Set(DEFAULT_COLUMNS);
    const known = new Set(OPTIONAL_COLUMNS.map((item) => item.column));
    return new Set(picked.filter((value): value is Column => known.has(value as Column)));
  } catch {
    return new Set(DEFAULT_COLUMNS);
  }
};

const parseSort = (raw: string | null): RunsSort => {
  const [column, dir] = (raw ?? "").split(":");
  return column && (SORTABLE_COLUMNS as readonly string[]).includes(column)
    ? { column: column as Column, dir: dir === "desc" ? -1 : 1 }
    : DEFAULT_RUNS_SORT;
};

const FILTER_EXAMPLE = "Filter, e.g.  system:peo_dp25_n4  kind:train-monitor  status:failed";

interface Chip {
  key: string;
  label: string;
  remove: (filters: WorkspaceRunsFilters) => WorkspaceRunsFilters;
}

/** The facet picks, as the field's chips. */
const chipsOf = (
  filters: WorkspaceRunsFilters,
  names: { projects: Map<string, string>; experiments: Map<string, string> },
): Chip[] => {
  const picks = (key: ArrayFilterKey, prefix: string, label: (value: string) => string): Chip[] =>
    (filters[key] ?? []).map((value) => ({
      key: `${key}:${value}`,
      label: `${prefix}:${label(value)}`,
      remove: (current) => toggleArrayFilter(current, key, value),
    }));
  const statusWord = (value: string): string =>
    CHART_GROUPS.find((group) => group.id === value)?.label.toLowerCase() ?? value;
  return [
    ...picks("status", "status", statusWord),
    ...picks("projectId", "project", (value) => names.projects.get(value) ?? value),
    ...picks("experimentId", "experiment", (value) => names.experiments.get(value) ?? value),
    ...picks("target", "target", (value) => value),
    ...picks("backend", "backend", (value) => value),
    ...picks("cluster", "cluster", (value) => value),
    ...(filters.finished
      ? [
          {
            key: `finished:${filters.finished}`,
            label: `finished:${filters.finished}`,
            remove: (current: WorkspaceRunsFilters) => setFinished(current, null),
          },
        ]
      : []),
  ];
};

export const RunsPage = (_props: RunsPageProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { writeDeniedReason } = usePermissions();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const filters = useMemo<WorkspaceRunsFilters>(
    () => parseFilterParams(searchParams),
    [searchParams],
  );
  const sort = useMemo(() => parseSort(searchParams.get("sort")), [searchParams]);
  const { rows, truncated, unreachable, loading, error, refresh } = useWorkspaceRuns();
  const filteredRuns = useMemo(() => applyFilters(rows, filters), [rows, filters]);
  const [columns, setColumns] = useState<Set<Column>>(readColumns);
  const toggleColumn = (column: Column): void =>
    setColumns((current) => {
      const next = new Set(current);
      if (next.has(column)) next.delete(column);
      else next.add(column);
      try {
        window.localStorage.setItem(COLUMNS_KEY, JSON.stringify([...next]));
      } catch {
        // A private window keeps the choice for this page only.
      }
      return next;
    });

  const setFilters = useCallback(
    (next: WorkspaceRunsFilters) =>
      setSearchParams((previous) => writeFilterParams(previous, next), { replace: true }),
    [setSearchParams],
  );
  const setSort = (next: RunsSort): void =>
    setSearchParams(
      (previous) => {
        const params = new URLSearchParams(previous);
        if (next.column === DEFAULT_RUNS_SORT.column && next.dir === DEFAULT_RUNS_SORT.dir) {
          params.delete("sort");
        } else {
          params.set("sort", `${next.column}:${next.dir === 1 ? "asc" : "desc"}`);
        }
        return params;
      },
      { replace: true },
    );

  const names = useMemo(
    () => ({
      projects: new Map(rows.map((row) => [row.projectId, row.projectName])),
      experiments: new Map(rows.map((row) => [row.experimentId, row.experimentName])),
    }),
    [rows],
  );
  const chips = chipsOf(filters, names);
  // The field edits the free tokens; facet tokens are absorbed into picks on ↵ and on blur.
  const [draft, setDraft] = useState(filters.q ?? "");
  useEffect(() => setDraft(filters.q ?? ""), [filters.q]);
  const projects = useMemo(
    () => [...names.projects].map(([id, name]) => ({ id, name })),
    [names.projects],
  );
  const commitDraft = (): void =>
    setFilters(absorbFacetTokens({ ...filters, q: undefined }, draft, projects));

  const [selection, setSelection] = useState<MultiSelectState>(EMPTY_SELECTION);
  const selectedRows = filteredRuns.filter((run) => selection.selected.has(workspaceRunKey(run)));

  // The highlighted row is the one the Preview shows (L12).
  const preview = usePreview();
  const previewed = preview.target?.kind === "run" ? preview.target : null;
  const previewedKey = previewed
    ? (rows
        .filter(
          (row) =>
            row.id === previewed.runId &&
            (!previewed.workspaceKey || row.workspaceKey === previewed.workspaceKey),
        )
        .map(workspaceRunKey)[0] ?? null)
    : null;
  const runTarget = (run: WorkspaceRunRow): PreviewTarget => ({
    kind: "run",
    runId: run.id,
    projectId: run.projectId,
    experimentId: run.experimentId,
    workspaceKey: run.workspaceKey,
    label: runLabel(run),
  });

  const copy = (text: string, what: string): void => {
    void navigator.clipboard.writeText(text);
    toast(`Copied ${what}`);
  };
  const deleteRun = async (run: WorkspaceRunRow): Promise<void> => {
    const { label, jobId } = buildRunLabel(run.parameters, runLabel(run));
    const named = jobId ? `${label} ${jobId}` : label;
    const confirmed = await confirm({
      title: `Delete run “${named}”?`,
      description: `Its attempts, logs and files in ${run.experimentName} are removed. A run that is still active, has registered products or is cited by a document is kept, and molab says why.`,
      confirmLabel: "Delete run",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await runsApi.deleteRun(run.projectId, run.experimentId, run.id);
      toast.success(`Deleted ${named}`);
      setSelection(EMPTY_SELECTION);
      refresh();
    } catch (err) {
      toast.error("Could not delete the run.", apiErrorMessage(err, "The server refused."));
    }
  };

  const count =
    filteredRuns.length === rows.length
      ? `${rows.length} runs`
      : `${filteredRuns.length} of ${rows.length} runs`;
  const trouble = [
    truncated ? "the first 1000 shown" : null,
    unreachable.length > 0 ? `${unreachable.join(", ")} unreachable` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const firstLoad = loading && rows.length === 0;

  return (
    <EntityPage icon={VideoClipRegular} title="Runs" headerless>
      <div className={layoutStyles.column}>
        <div className={layoutStyles.row}>
          <Input
            appearance="underline"
            className={mergeClasses(
              layoutStyles.filterField,
              (chips.length > 0 || !!filters.q) && layoutStyles.activeFilter,
            )}
            input={{ className: layoutStyles.filterInput }}
            contentBefore={{
              className: layoutStyles.chips,
              children: (
                <>
                  <FilterRegular aria-hidden className={layoutStyles.filterIcon} />
                  {chips.map((chip) => (
                    <span key={chip.key} className={layoutStyles.chip}>
                      {chip.label}
                      <Tooltip content={`Remove ${chip.label}`} relationship="label">
                        <Button
                          appearance="transparent"
                          type="button"
                          aria-label={`Remove ${chip.label}`}
                          onClick={() => setFilters(chip.remove(filters))}
                          className={layoutStyles.chipRemove}
                          icon={<DismissRegular aria-hidden className={layoutStyles.chipIcon} />}
                        />
                      </Tooltip>
                    </span>
                  ))}
                </>
              ),
            }}
            type="search"
            aria-label="Filter runs"
            placeholder={chips.length > 0 ? "" : FILTER_EXAMPLE}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitDraft();
              if (event.key === "Backspace" && draft === "" && chips.length > 0) {
                setFilters((chips.at(-1) as Chip).remove(filters));
              }
            }}
          />
          {firstLoad ? null : (
            <span className={layoutStyles.caption}>
              {count}
              {trouble ? ` · ${trouble}` : ""}
            </span>
          )}
          <Menu checkedValues={{ columns: [...columns] }} positioning="below-end">
            <MenuTrigger disableButtonEnhancement>
              <Button icon={<ChevronDownRegular />} iconPosition="after">
                Columns
              </Button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                {OPTIONAL_COLUMNS.map((item) => (
                  <MenuItemCheckbox
                    key={item.column}
                    name="columns"
                    value={item.column}
                    onClick={() => toggleColumn(item.column)}
                  >
                    {item.label}
                  </MenuItemCheckbox>
                ))}
              </MenuList>
            </MenuPopover>
          </Menu>
        </div>
        {selectedRows.length > 0 ? (
          <div className={mergeClasses(layoutStyles.row, layoutStyles.selectionRow)}>
            <SelectionActions
              runs={selectedRows}
              experimentName={(id) => names.experiments.get(id) ?? id}
              onClear={() => setSelection(EMPTY_SELECTION)}
              showScope
            />
          </div>
        ) : null}
        {error && !isSoftRemoteWait(error) ? (
          <div className={layoutStyles.errorRow}>
            <ErrorBar sentence="Could not load runs." detail={error} />
          </div>
        ) : null}
        <div className={layoutStyles.scrollArea}>
          <WorkspaceRunsTable
            runs={filteredRuns}
            loading={firstLoad}
            columns={columns}
            previewedKey={previewedKey}
            onPreview={(run) => preview.preview(runTarget(run))}
            onOpen={(run, background = false) => preview.open(runTarget(run), { background })}
            selection={selection}
            onSelectionChange={setSelection}
            sort={sort}
            onSortChange={setSort}
            rowActions={{
              onOpen: (run) => preview.open(runTarget(run)),
              onOpenMetrics: (run) =>
                void navigate(runPath(run.projectId, run.experimentId, run.id, "metrics")),
              onCopyJobId: (_run, jobId) => copy(jobId, "job id"),
              onCopyPath: (run) => copy(run.path, "run path"),
              onDelete: (run) => void deleteRun(run),
              deleteDeniedReason: writeDeniedReason,
            }}
          />
          {!loading && !error && !filteredRuns.length && (
            <EmptyState
              title={
                rows.length
                  ? `No run matches “${[...chips.map((chip) => chip.label), draft].filter(Boolean).join(" ")}”.`
                  : "No runs"
              }
              action={
                rows.length ? (
                  <Button
                    onClick={() => {
                      setDraft("");
                      setFilters({});
                    }}
                  >
                    Clear filter
                  </Button>
                ) : (
                  <Button onClick={() => navigate("/projects")}>Open projects</Button>
                )
              }
            />
          )}
        </div>
      </div>
      {confirmDialog}
    </EntityPage>
  );
};
