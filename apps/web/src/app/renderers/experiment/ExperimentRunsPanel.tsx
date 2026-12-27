/**
 * Experiment · Runs: one table, grouped by a parameter when there are many
 * runs. A click previews a run, its name opens it; ticking runs swaps the
 * toolbar for what can be done with them, and two or more open side by side in
 * a pane. Filter, statuses and grouping live in the URL.
 */

import { type JSX, type MouseEvent, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "@/app/components/entity";
import { countsOf, View, ViewBar } from "@/app/components/entity/view";
import { runPath } from "@/app/entities/paths";
import { compareInMetricsPath } from "@/app/renderers/experiment/compareInMetrics";
import {
  NO_GROUP,
  RunsFilters,
  type RunsNarrowing,
  RunsSelection,
  RunsView,
} from "@/app/renderers/experiment/RunsBar";
import { RunsCompare } from "@/app/renderers/experiment/RunsCompare";
import {
  type RunAction,
  type RunsGroupRows,
  type RunsSort,
  RunsTable,
} from "@/app/renderers/experiment/RunsTable";
import { naturalCompare, orderFacts, type RunFacts } from "@/app/renderers/experiment/runFacts";
import {
  defaultGroup,
  groupRuns,
  runColumns,
  runNames,
} from "@/app/renderers/experiment/runsTableModel";
import { useMetricSeries } from "@/app/renderers/experiment/useMetricSeries";
import { useRunBatch } from "@/app/renderers/experiment/useRunBatch";
import { varyingParameters } from "@/app/renderers/overview/scopeOverview";
import { useRunningProgress } from "@/app/renderers/overview/useRunningProgress";
import { type MultiSelectState, nextSelection } from "@/app/runs/nextSelection";
import { filterRuns } from "@/app/runs/runsFilter";
import { useResolveRuns } from "@/app/runs/useResolveRuns";
import type { RunSummary } from "@/app/types";
import { copyText } from "@/lib/copyText";
import { downloadCsv } from "@/lib/csv";

export interface ExperimentRunsProps {
  experimentName: string;
  runs: readonly RunSummary[];
  facts: readonly RunFacts[];
  narrowing: RunsNarrowing;
  onNarrowingChange: (next: Partial<RunsNarrowing>) => void;
  writeDeniedReason?: string | null;
  onPreview: (run: RunSummary) => void;
  onOpen: (run: RunSummary) => void;
  onChanged: () => void;
}

const NOTHING_SELECTED: MultiSelectState = { selected: new Set(), anchor: null };
/** With more runs than this, only the first group starts open. */
const MAX_OPEN_RUNS = 30;

const distinct = (values: readonly (string | null)[]): string[] =>
  [...new Set(values.flatMap((value) => (value ? [value] : [])))].sort(naturalCompare);

/** Runs the filter text and the Kind and System choices leave; statuses are counted over these. */
const narrow = (
  facts: readonly RunFacts[],
  names: ReadonlyMap<string, string>,
  { filter, kind, system }: RunsNarrowing,
): RunFacts[] => {
  const byText = new Set(
    filterRuns(
      facts.map((fact) => ({
        id: fact.id,
        title: `${names.get(fact.id) ?? fact.label} ${fact.jobId}`,
        status: fact.status,
        parameters: fact.run.parameters ?? {},
      })),
      filter,
    ).map((row) => row.id),
  );
  return facts.filter(
    (fact) =>
      byText.has(fact.id) && (!kind || fact.kind === kind) && (!system || fact.system === system),
  );
};

export const ExperimentRuns = ({
  experimentName,
  runs,
  facts,
  narrowing,
  onNarrowingChange,
  writeDeniedReason,
  onPreview,
  onOpen,
  onChanged,
}: ExperimentRunsProps): JSX.Element => {
  const navigate = useNavigate();
  const [sort, setSort] = useState<RunsSort>({ id: "run", desc: false });
  const [selection, setSelection] = useState<MultiSelectState>(NOTHING_SELECTED);
  // Only what the person changed: columns and groups otherwise follow the data.
  const [chosenColumns, setChosenColumns] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [toggledGroups, setToggledGroups] = useState<ReadonlySet<string>>(new Set());
  const [compareClosed, setCompareClosed] = useState(false);
  const batch = useRunBatch(onChanged);
  const resolve = useResolveRuns(onChanged);

  const runById = useMemo(() => new Map(runs.map((run) => [run.id, run])), [runs]);
  const group = narrowing.group === NO_GROUP ? null : (narrowing.group ?? defaultGroup(facts));
  const groupOptions = useMemo(() => {
    const keys = varyingParameters(facts).map((entry) => entry.key);
    return group && !keys.includes(group) ? [...keys, group] : keys;
  }, [facts, group]);
  const titles = useMemo(() => runNames(runs, facts, null), [runs, facts]);
  const names = useMemo(() => runNames(runs, facts, group), [runs, facts, group]);
  const running = useMemo(() => facts.filter((fact) => fact.status === "running"), [facts]);
  const tasks = useRunningProgress(running);
  const progress = new Map(
    running.flatMap((fact, index) => {
      const task = tasks[index];
      return task ? [[fact.id, task] as const] : [];
    }),
  );

  const narrowed = useMemo(() => narrow(facts, titles, narrowing), [facts, titles, narrowing]);
  const shown = useMemo(
    () =>
      narrowed.filter(
        (fact) => narrowing.statuses.length === 0 || narrowing.statuses.includes(fact.status),
      ),
    [narrowed, narrowing.statuses],
  );

  const groupRows = (ordered: readonly RunFacts[]): RunsGroupRows[] => {
    if (!group) return [{ title: null, facts: [...ordered], open: true }];
    return groupRuns(ordered, group).map(({ title, facts: members }, index) => {
      const openAtFirst = ordered.length <= MAX_OPEN_RUNS || index === 0;
      return { title, facts: members, open: openAtFirst !== toggledGroups.has(title) };
    });
  };
  const byName = (fact: RunFacts): string => names.get(fact.id) ?? fact.label;

  // What is ticked is read first, then what is on screen, then the closed groups.
  const picked = facts.filter((fact) => selection.selected.has(fact.id));
  const readOrder = groupRows(orderFacts(shown, byName, false)).sort(
    (a, b) => Number(b.open) - Number(a.open),
  );
  const readKey = [
    ...new Set([...picked, ...readOrder.flatMap((entry) => entry.facts)].map((fact) => fact.id)),
  ].join("\n");
  const toRead = useMemo(
    () => readKey.split("\n").flatMap((id) => runById.get(id) ?? []),
    [readKey, runById],
  );
  const metrics = useMetricSeries(toRead);

  const columns = useMemo(
    () => runColumns(facts, metrics.columns, metrics.series, metrics.read),
    [facts, metrics],
  );
  const visible = columns.filter((column) => chosenColumns.get(column.id) ?? column.shown);
  const sortValue = columns.find((column) => column.id === sort.id)?.value ?? byName;
  const groups = groupRows(orderFacts(shown, sortValue, sort.desc));
  const orderedIds = groups.flatMap((entry) =>
    entry.open ? entry.facts.map((fact) => fact.id) : [],
  );

  const select = (next: MultiSelectState): void => {
    setSelection(next);
    setCompareClosed(false);
  };
  const clear = (): void => select(NOTHING_SELECTED);
  const pickedRuns = picked.flatMap((fact) => runById.get(fact.id) ?? []);
  const openInMetrics = (fact: RunFacts): void =>
    void navigate(runPath(fact.run.projectId, fact.run.experimentId, fact.id, "metrics"));

  const clickRow = (fact: RunFacts, event: MouseEvent): void => {
    const meta = event.metaKey || event.ctrlKey;
    if (event.shiftKey || meta) {
      select(
        nextSelection(selection, orderedIds.indexOf(fact.id), orderedIds, {
          shift: event.shiftKey,
          meta,
        }),
      );
      return;
    }
    const run = runById.get(fact.id);
    if (run) onPreview(run);
  };
  const actionsOf = (fact: RunFacts): RunAction[] => {
    const run = runById.get(fact.id);
    if (!run) return [];
    return [
      { label: "Open run", onSelect: () => onOpen(run) },
      { label: "Open in Metrics", onSelect: () => openInMetrics(fact) },
      ...(fact.jobId
        ? [{ label: "Copy job id", onSelect: () => void copyText(fact.jobId, "job id") }]
        : []),
      { label: "Copy run path", onSelect: () => void copyText(run.path, "run path") },
    ];
  };
  const exportRows = (): void =>
    downloadCsv(`${experimentName} runs`, [
      ["Run", "Status", ...visible.map((column) => column.label)],
      ...groups
        .flatMap((entry) => entry.facts)
        .map((fact) => [
          titles.get(fact.id),
          fact.status,
          ...visible.map((column) =>
            typeof column.value(fact) === "number" && !["started", "finished"].includes(column.id)
              ? column.value(fact)
              : column.text(fact),
          ),
        ]),
    ]);

  if (facts.length === 0) return <EmptyState title="No runs yet" density="compact" />;

  const selecting = picked.length > 0;
  return (
    <View>
      <ViewBar
        label="Runs"
        end={
          <RunsView
            group={group}
            groups={groupOptions}
            onGroup={(next) => onNarrowingChange({ group: next })}
            columns={columns}
            shown={visible.map((column) => column.id)}
            onColumns={(ids) =>
              setChosenColumns(new Map(columns.map(({ id }) => [id, ids.includes(id)])))
            }
            onExport={selecting ? undefined : exportRows}
          />
        }
      >
        {selecting ? (
          <RunsSelection
            count={picked.length}
            attentionCount={picked.filter((fact) => fact.open).length}
            busy={batch.busy || resolve.isPending}
            writeDeniedReason={writeDeniedReason}
            onClear={clear}
            onOpenMetrics={() => {
              const [first] = picked;
              if (!first) return;
              if (picked.length === 1) openInMetrics(first);
              else
                void navigate(
                  compareInMetricsPath(
                    first.run,
                    picked.map((fact) => fact.id),
                  ),
                );
            }}
            onRerun={() => void batch.rerun(pickedRuns)}
            onResolve={() =>
              resolve.mutate({ runs: picked.filter((fact) => fact.open).map((fact) => fact.run) })
            }
            onCopyNames={() =>
              void copyText(
                picked.map((fact) => titles.get(fact.id) ?? fact.label).join("\n"),
                "names",
              )
            }
            onDelete={() => void batch.remove(pickedRuns).then((asked) => asked && clear())}
          />
        ) : (
          <RunsFilters
            narrowing={narrowing}
            counts={countsOf(narrowed.map((fact) => fact.status))}
            kinds={distinct(facts.map((fact) => fact.kind))}
            systems={distinct(facts.map((fact) => fact.system))}
            onChange={onNarrowingChange}
          />
        )}
      </ViewBar>
      {shown.length === 0 ? (
        <EmptyState title="No run matches these filters" density="compact" />
      ) : (
        <RunsTable
          groups={groups}
          columns={visible}
          names={names}
          progress={progress}
          sort={sort}
          onSort={setSort}
          selected={selection.selected}
          onSelect={(ids, on) => {
            const others = [...selection.selected].filter((id) => !ids.includes(id));
            select({
              selected: new Set(on ? [...others, ...ids] : others),
              anchor: orderedIds.indexOf(ids[0] ?? ""),
            });
          }}
          onToggleGroup={(title) =>
            setToggledGroups(
              (current) =>
                new Set(
                  current.has(title)
                    ? [...current].filter((item) => item !== title)
                    : [...current, title],
                ),
            )
          }
          onRowClick={clickRow}
          onOpen={(fact) => {
            const run = runById.get(fact.id);
            if (run) onOpen(run);
          }}
          actionsOf={actionsOf}
        />
      )}
      {picked.length > 1 && !compareClosed && (
        <RunsCompare
          facts={picked}
          columns={visible}
          metrics={metrics.columns}
          series={metrics.series}
          onClose={() => setCompareClosed(true)}
        />
      )}
      {batch.dialog}
    </View>
  );
};
