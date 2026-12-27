/**
 * The workspace Runs page: the table of an experiment's runs, over every run
 * of the workspace. The side bar is the filter view (`RunsFacetPanel`); its
 * picks show beside the search box, where each can be dropped. Filter, sort
 * and grouping live in the URL.
 */

import { Button, makeStyles, Tag, TagGroup } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, type MouseEvent, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { isSoftRemoteWait } from "@/api/errors";
import { usePermissions } from "@/app/auth";
import { EmptyState, EntityPage } from "@/app/components/entity";
import { Muted, View, ViewBar } from "@/app/components/entity/view";
import { runPath } from "@/app/entities/paths";
import type { NavigationLandingProps } from "@/app/navigation/sections";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import {
  checkCompareSelection,
  compareInMetricsPath,
} from "@/app/renderers/experiment/compareInMetrics";
import { NO_GROUP, RunsSearch, RunsSelection, RunsView } from "@/app/renderers/experiment/RunsBar";
import {
  type RunAction,
  type RunsGroupRows,
  RunsTable,
} from "@/app/renderers/experiment/RunsTable";
import { orderFacts, type RunFacts } from "@/app/renderers/experiment/runFacts";
import { useRunBatch } from "@/app/renderers/experiment/useRunBatch";
import { useRunningProgress } from "@/app/renderers/overview/useRunningProgress";
import { type MultiSelectState, nextSelection } from "@/app/runs/nextSelection";
import { runLabel } from "@/app/runs/runTitle";
import { WorkbenchOperationState } from "@/components/workbench";
import { copyText } from "@/lib/copyText";
import { downloadCsv } from "@/lib/csv";
import { ui } from "@/lib/ui-tokens";
import { applyFilters } from "./aggregates";
import { absorbFacetTokens, parseFilterParams, writeFilterParams } from "./filterParams";
import { runSummaryFromRow } from "./projections";
import {
  filterPicks,
  groupByScope,
  parseSort,
  RUN_GROUPS,
  sortParam,
  workspaceRunColumns,
} from "./runsPageModel";
import type { WorkspaceRunRow, WorkspaceRunsFilters } from "./types";
import { useResolveRuns } from "./useResolveRuns";
import { useRunColumns } from "./useRunColumns";
import { useWorkspaceRuns } from "./useWorkspaceRuns";
import { workspaceFacts, workspaceRunKey } from "./workspaceFacts";

const useStyles = makeStyles({ picks: { flexWrap: "wrap" } });

const NOTHING_SELECTED: MultiSelectState = { selected: new Set(), anchor: null };

const targetOf = (run: WorkspaceRunRow): PreviewTarget => ({
  kind: "run",
  runId: run.id,
  projectId: run.projectId,
  experimentId: run.experimentId,
  workspaceKey: run.workspaceKey,
  label: runLabel(run),
});

/** Filter, sort and grouping, read from and written to the URL. */
const useRunsUrl = () => {
  const [params, setParams] = useSearchParams();
  const set = (name: string, value: string | null): void =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value === null) next.delete(name);
        else next.set(name, value);
        return next;
      },
      { replace: true },
    );
  return {
    filters: useMemo<WorkspaceRunsFilters>(() => parseFilterParams(params), [params]),
    sort: useMemo(() => parseSort(params.get("sort")), [params]),
    group: RUN_GROUPS.find((name) => name === params.get("group")) ?? null,
    set,
    setFilters: (next: WorkspaceRunsFilters): void =>
      setParams((previous) => writeFilterParams(previous, next), { replace: true }),
  };
};

const useWorkspaceProgress = (facts: readonly RunFacts[]) => {
  const running = useMemo(
    () => facts.filter((fact) => fact.status === "running").slice(0, ui.list.regular),
    [facts],
  );
  const tasks = useRunningProgress(running);
  return new Map(
    running.flatMap((fact, index) => {
      const task = tasks[index];
      return task ? [[fact.id, task] as const] : [];
    }),
  );
};

export const RunsPage = ({ onRefresh }: NavigationLandingProps): JSX.Element => {
  const styles = useStyles();
  const navigate = useNavigate();
  const preview = usePreview();
  const { writeDeniedReason } = usePermissions();
  const { rows, truncated, unreachable, loading, error, refresh } = useWorkspaceRuns();
  const { filters, sort, group, set, setFilters } = useRunsUrl();
  const [selection, setSelection] = useState<MultiSelectState>(NOTHING_SELECTED);
  const [closedGroups, setClosedGroups] = useState<ReadonlySet<string>>(new Set());
  const [chosenColumns, setChosenColumns] = useRunColumns();
  const reload = (): void => {
    refresh();
    onRefresh();
  };
  const batch = useRunBatch(reload);
  const resolve = useResolveRuns(reload);

  const rowById = useMemo(() => new Map(rows.map((row) => [workspaceRunKey(row), row])), [rows]);
  const names = useMemo(
    () => new Map([...rowById].map(([id, row]) => [id, runLabel(row)])),
    [rowById],
  );
  const facts = useMemo(() => workspaceFacts(rows, Date.now()), [rows]);
  const shown = useMemo(() => {
    const kept = new Set(applyFilters(rows, filters).map(workspaceRunKey));
    return facts.filter((fact) => kept.has(fact.id));
  }, [rows, facts, filters]);
  const progress = useWorkspaceProgress(shown);

  const rowOf = (fact: RunFacts): WorkspaceRunRow | undefined => rowById.get(fact.id);
  const nameOf = (fact: RunFacts): string => names.get(fact.id) ?? fact.label;
  const columns = workspaceRunColumns(facts, rowOf);
  const chosen = columns.filter(({ id, shown: byDefault }) =>
    chosenColumns ? chosenColumns.includes(id) : byDefault,
  );
  // The group rows already say it.
  const visible = chosen.filter(({ label }) => label !== group);
  const ordered = orderFacts(
    shown,
    columns.find((column) => column.id === sort.id)?.value ?? nameOf,
    sort.desc,
  );
  const groups: RunsGroupRows[] = group
    ? groupByScope(ordered, group, rowOf).map((entry) => ({
        ...entry,
        open: !closedGroups.has(entry.title),
      }))
    : [{ title: null, facts: ordered, open: true }];
  const orderedIds = groups.flatMap((entry) =>
    entry.open ? entry.facts.map((fact) => fact.id) : [],
  );
  const picked = shown.filter((fact) => selection.selected.has(fact.id));
  const pickedRows = picked.flatMap((fact) => rowOf(fact) ?? []);
  const pickedRuns = pickedRows.map(runSummaryFromRow);
  const compare = checkCompareSelection(
    pickedRows,
    (id) => pickedRows.find((row) => row.experimentId === id)?.experimentName ?? id,
  );
  const clear = (): void => setSelection(NOTHING_SELECTED);

  const openMetrics = ({ projectId, experimentId, id }: WorkspaceRunRow): void =>
    void navigate(runPath(projectId, experimentId, id, "metrics"));
  const open = (fact: RunFacts): void => {
    const row = rowOf(fact);
    if (row) preview.open(targetOf(row));
  };
  const clickRow = (fact: RunFacts, event: MouseEvent): void => {
    const row = rowOf(fact);
    const meta = event.metaKey || event.ctrlKey;
    if (event.shiftKey || meta)
      setSelection(
        nextSelection(selection, orderedIds.indexOf(fact.id), orderedIds, {
          shift: event.shiftKey,
          meta,
        }),
      );
    else if (row) preview.preview(targetOf(row));
  };
  const actionsOf = (fact: RunFacts): RunAction[] => {
    const row = rowOf(fact);
    if (!row) return [];
    return [
      { label: "Open run", onSelect: () => open(fact) },
      { label: "Open in Metrics", onSelect: () => openMetrics(row) },
      ...(fact.jobId
        ? [{ label: "Copy job id", onSelect: () => copyText(fact.jobId, "job id") }]
        : []),
      { label: "Copy run path", onSelect: () => copyText(row.path, "run path") },
      {
        label: "Delete run…",
        disabled: Boolean(writeDeniedReason),
        onSelect: () => void batch.remove([runSummaryFromRow(row)]),
      },
    ];
  };
  const exportRows = (): void =>
    downloadCsv("runs", [
      ["Run", "Status", ...visible.map((column) => column.label)],
      ...ordered.map((fact) => [
        nameOf(fact),
        fact.status,
        ...visible.map((column) => column.text(fact)),
      ]),
    ]);

  const picks = filterPicks(filters, rows);
  const projects = [...new Map(rows.map((row) => [row.projectId, row.projectName]))].map(
    ([id, name]) => ({ id, name }),
  );
  const selecting = picked.length > 0;
  const notes = [
    shown.length < rows.length && `${shown.length} of ${rows.length} runs`,
    truncated && "not every run is listed",
    unreachable.length > 0 && `${unreachable.join(", ")} unreachable`,
  ].filter(Boolean);

  const body = (): JSX.Element => {
    if (loading && rows.length === 0)
      return (
        <WorkbenchOperationState
          kind="loading"
          title="Loading runs…"
          skeletonRows={ui.skeleton.regular}
        />
      );
    if (rows.length === 0)
      return (
        <EmptyState
          title="No runs yet"
          action={<Button onClick={() => void navigate("/projects")}>Open projects</Button>}
        />
      );
    if (shown.length === 0)
      return (
        <EmptyState
          title="No run matches these filters"
          action={<Button onClick={() => setFilters({})}>Clear filters</Button>}
        />
      );
    return (
      <RunsTable
        groups={groups}
        columns={visible}
        names={names}
        progress={progress}
        sort={sort}
        onSort={(next) => set("sort", sortParam(next))}
        selected={selection.selected}
        onSelect={(ids, on) => {
          const others = [...selection.selected].filter((id) => !ids.includes(id));
          setSelection({
            selected: new Set(on ? [...others, ...ids] : others),
            anchor: orderedIds.indexOf(ids[0] ?? ""),
          });
        }}
        onToggleGroup={(title) =>
          setClosedGroups(
            (current) =>
              new Set(
                current.has(title)
                  ? [...current].filter((item) => item !== title)
                  : [...current, title],
              ),
          )
        }
        onRowClick={clickRow}
        onOpen={open}
        previewed={
          ordered.find((fact) => {
            const row = rowOf(fact);
            return row && preview.isPreviewed(targetOf(row));
          })?.id ?? null
        }
        actionsOf={actionsOf}
      />
    );
  };

  return (
    <EntityPage title="Runs">
      <View>
        {error && !isSoftRemoteWait(error) && (
          <ErrorBar sentence="Could not load runs." detail={error} />
        )}
        {rows.length > 0 && (
          <ViewBar
            label="Runs"
            end={
              <>
                {notes.length > 0 && <Muted>{notes.join(" · ")}</Muted>}
                <RunsView
                  group={group}
                  groups={projects.length > 1 ? RUN_GROUPS : ["Experiment"]}
                  onGroup={(next) => set("group", next === NO_GROUP ? null : next)}
                  columns={columns}
                  shown={chosen.map((column) => column.id)}
                  onColumns={setChosenColumns}
                  onExport={selecting ? undefined : exportRows}
                />
              </>
            }
          >
            {selecting ? (
              <RunsSelection
                count={picked.length}
                attentionCount={picked.filter((fact) => fact.open).length}
                busy={batch.busy || resolve.isPending}
                writeDeniedReason={writeDeniedReason}
                metricsDeniedReason={picked.length > 1 && !compare.ok ? compare.reason : null}
                onClear={clear}
                onOpenMetrics={() => {
                  const [only] = pickedRows;
                  if (compare.ok) void navigate(compareInMetricsPath(compare.ref, compare.runIds));
                  else if (only) openMetrics(only);
                }}
                onRerun={() => void batch.rerun(pickedRuns)}
                onResolve={() =>
                  resolve.mutate({
                    runs: picked.filter((fact) => fact.open).map((fact) => fact.run),
                  })
                }
                onCopyNames={() => copyText(picked.map(nameOf).join("\n"), "names")}
                onDelete={() => void batch.remove(pickedRuns).then((asked) => asked && clear())}
              />
            ) : (
              <>
                <RunsSearch
                  key={filters.q}
                  filter={filters.q ?? ""}
                  onChange={(text) =>
                    setFilters(absorbFacetTokens({ ...filters, q: undefined }, text, projects))
                  }
                />
                {picks.length > 0 && (
                  <TagGroup
                    aria-label="Filters"
                    size="small"
                    className={styles.picks}
                    onDismiss={(_, { value }) => {
                      const pick = picks.find(({ key }) => key === value);
                      if (pick) setFilters(pick.remove(filters));
                    }}
                  >
                    {picks.map(({ key, label }) => (
                      <Tag
                        key={key}
                        value={key}
                        dismissible
                        dismissIcon={{ "aria-label": `Remove ${label}` }}
                      >
                        {label}
                      </Tag>
                    ))}
                  </TagGroup>
                )}
              </>
            )}
          </ViewBar>
        )}
        {body()}
      </View>
      {batch.dialog}
    </EntityPage>
  );
};
