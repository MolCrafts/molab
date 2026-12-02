/**
 * The workspace Runs tab (Figma L05-1 … L05-3): a filter bar, then one table
 * of every run. The side bar is the filter view (`RunsFacetPanel`); its picks
 * show in the bar as chips and the bar takes the same tokens as an
 * experiment's Runs (`status:` `project:` `target:` `started:` become picks,
 * anything else filters by title, parameters, project or experiment). The
 * count in the bar is the one place the filter's size is said. Selection swaps
 * the bar for the L03 selection bar.
 */
import {
  Button,
  Input,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowSyncRegular,
  DismissRegular,
  FilterRegular,
  VideoClipRegular,
} from "@fluentui/react-icons";
import { type JSX, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { isSoftRemoteWait } from "@/api/errors";
import { useCompareSet } from "@/app/compare";
import { itemFromWorkspaceRunRow } from "@/app/compare/entries";
import { EntityPage } from "@/app/components/entity";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { runLabel } from "@/app/runs/runTitle";
import { SelectionActions } from "@/app/runs/SelectionActions";
import { CHART_GROUPS } from "@/app/status/vocabulary";
import type { WorkspaceSnapshot } from "@/app/types";
import { FailureMessage } from "@/components/FailureMessage";
import { applyFilters } from "./aggregates";
import {
  type ArrayFilterKey,
  absorbFacetTokens,
  parseFilterParams,
  toggleArrayFilter,
  toggleStarted,
  writeFilterParams,
} from "./filterParams";
import { runSummaryFromRow } from "./projections";
import type { RunsStartedWindow, WorkspaceRunRow, WorkspaceRunsFilters } from "./types";
import type { MultiSelectState } from "./useRunMultiSelect";
import { useWorkspaceRuns } from "./useWorkspaceRuns";
import {
  DEFAULT_RUNS_SORT,
  type RunsSort,
  WorkspaceRunsTable,
  workspaceRunKey,
} from "./WorkspaceRunsTable";

const useLayoutStyles = makeStyles({
  busy: {
    animationName: { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } },
    animationDuration: "2s",
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
    "@media (prefers-reduced-motion: reduce)": { animationName: "none" },
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
  column: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    minHeight: "36px",
    flexShrink: "0",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: "4px",
  },
  content: {
    backgroundColor: tokens.colorBrandBackground2,
  },
  filterField: {
    width: "min(36rem, 100%)",
    minWidth: "0",
    flexWrap: "wrap",
  },
  filterChips: {
    maxWidth: "100%",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXS,
  },
  activeFilter: {
    ...shorthands.borderColor(tokens.colorBrandStroke1),
  },
  runsPageIcon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  runsPageRow2: {
    display: "inline-flex",
    height: "20px",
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
  runsPageRow3: {
    display: "flex",
    width: "20px",
    height: "20px",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
  },
  runsPageIcon2: {
    width: "12px",
    height: "12px",
  },
  filterRuns: {
    height: "24px",
    minWidth: "96px",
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
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  runsPageCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runsPageContent3: {
    paddingInline: tokens.spacingHorizontalXXL,
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
  },
  text: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
});

interface RunsPageProps {
  snapshot: WorkspaceSnapshot;
}

const EMPTY_SELECTION: MultiSelectState = { selected: new Set<string>(), anchor: null };

const parseSort = (raw: string | null): RunsSort => {
  const [column, dir] = (raw ?? "").split(":");
  const columns = ["status", "run", "experiment", "attempt", "time", "age", "target", "id"];
  return column && columns.includes(column)
    ? { column: column as RunsSort["column"], dir: dir === "desc" ? -1 : 1 }
    : DEFAULT_RUNS_SORT;
};

interface Chip {
  key: string;
  label: string;
  remove: (filters: WorkspaceRunsFilters) => WorkspaceRunsFilters;
}

/** The facet picks, as the bar's chips. */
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
    ...(filters.started ?? []).map((window: RunsStartedWindow) => ({
      key: `started:${window}`,
      label: `started:${window}`,
      remove: (current: WorkspaceRunsFilters) => toggleStarted(current, window),
    })),
  ];
};

export const RunsPage = ({ snapshot }: RunsPageProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const filters = useMemo<WorkspaceRunsFilters>(
    () => parseFilterParams(searchParams),
    [searchParams],
  );
  const sort = useMemo(() => parseSort(searchParams.get("sort")), [searchParams]);
  const { rows, truncated, unreachable, loading, error, refresh } = useWorkspaceRuns();
  const filteredRuns = useMemo(() => applyFilters(rows, filters), [rows, filters]);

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
  // The bar edits the free tokens; facet tokens are absorbed into picks on ↵ and on blur.
  const [draft, setDraft] = useState(filters.q ?? "");
  useEffect(() => setDraft(filters.q ?? ""), [filters.q]);
  const projects = useMemo(
    () => [...names.projects].map(([id, name]) => ({ id, name })),
    [names.projects],
  );
  const commitDraft = (): void =>
    setFilters(absorbFacetTokens({ ...filters, q: undefined }, draft, projects));

  const compare = useCompareSet();
  const [selection, setSelection] = useState<MultiSelectState>(EMPTY_SELECTION);
  const selectedRows = filteredRuns.filter((run) => selection.selected.has(workspaceRunKey(run)));
  const workspaceLabels = useMemo(
    () => new Map(snapshot.workspaces.map((ws) => [ws.key, ws.label])),
    [snapshot.workspaces],
  );
  const compareSelected = (): void => {
    compare.addMany(
      selectedRows.map((run) =>
        itemFromWorkspaceRunRow(run, {
          key: run.workspaceKey,
          label: workspaceLabels.get(run.workspaceKey) ?? run.workspaceKey,
        }),
      ),
    );
    setSelection(EMPTY_SELECTION);
    navigate("/compare");
  };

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

  return (
    <EntityPage
      icon={VideoClipRegular}
      title="Runs"
      actions={
        <Button
          onClick={refresh}
          disabled={loading}
          appearance="subtle"
          size="small"
          aria-label={loading ? "Refreshing runs" : "Refresh runs"}
          title={loading ? "Refreshing runs" : "Refresh runs"}
          icon={
            <ArrowSyncRegular
              aria-hidden
              className={mergeClasses(layoutStyles.icon, loading && layoutStyles.busy)}
            />
          }
        />
      }
    >
      <div className={layoutStyles.column}>
        <div
          className={mergeClasses(
            layoutStyles.row,
            selectedRows.length > 0 && layoutStyles.content,
          )}
        >
          {selectedRows.length > 0 ? (
            <SelectionActions
              runs={selectedRows.map(runSummaryFromRow)}
              compareDisabledReason={null}
              onCompare={compareSelected}
              onClear={() => setSelection(EMPTY_SELECTION)}
              onChanged={() => {
                setSelection(EMPTY_SELECTION);
                refresh();
              }}
            />
          ) : (
            <>
              <Input
                appearance="underline"
                className={mergeClasses(
                  layoutStyles.filterField,
                  (chips.length > 0 || !!filters.q) && layoutStyles.activeFilter,
                )}
                input={{ className: layoutStyles.filterRuns }}
                contentBefore={{
                  className: layoutStyles.filterChips,
                  children: (
                    <>
                      <FilterRegular aria-hidden className={layoutStyles.runsPageIcon} />
                      {chips.map((chip) => (
                        <span key={chip.key} className={layoutStyles.runsPageRow2}>
                          {chip.label}
                          <Tooltip content={`Remove ${chip.label}`} relationship="label">
                            <Button
                              appearance="transparent"
                              type="button"
                              aria-label={`Remove ${chip.label}`}
                              onClick={() => setFilters(chip.remove(filters))}
                              className={layoutStyles.runsPageRow3}
                            >
                              <DismissRegular aria-hidden className={layoutStyles.runsPageIcon2} />
                            </Button>
                          </Tooltip>
                        </span>
                      ))}
                    </>
                  ),
                }}
                type="search"
                aria-label="Filter runs"
                placeholder={
                  chips.length > 0
                    ? ""
                    : "Filter  status:  project:  target:  driver:  timestep_fs>"
                }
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
              <span className={layoutStyles.caption}>{count}</span>
              {trouble ? <span className={layoutStyles.runsPageCaption}>· {trouble}</span> : null}
            </>
          )}
        </div>
        {error && !isSoftRemoteWait(error) ? (
          <div className={layoutStyles.runsPageContent3}>
            <FailureMessage title="Could not load runs">{error}</FailureMessage>
          </div>
        ) : null}
        <div className={layoutStyles.scrollArea}>
          <WorkspaceRunsTable
            runs={filteredRuns}
            previewedKey={previewedKey}
            onPreview={(run) => preview.preview(runTarget(run))}
            onOpen={(run, background = false) => preview.open(runTarget(run), { background })}
            selection={selection}
            onSelectionChange={setSelection}
            sort={sort}
            onSortChange={setSort}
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
    </EntityPage>
  );
};
