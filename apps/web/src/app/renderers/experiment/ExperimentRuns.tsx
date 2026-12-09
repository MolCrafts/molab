/**
 * Experiment Runs: the shared Explore template with one item per run. The
 * panel narrows the runs — the filter text (`status:failed`, `alpha:2`, words)
 * and a chosen parameter with one of its values, both kept in the URL — then
 * by status, and ticks the runs the plots draw. The right side is the runs
 * table (sort, columns, selection, preview) or the plots: each scalar result
 * against a chosen parameter and, on request, the runs' metric series. The
 * lifecycle verbs and Compare apply to the runs left ticked.
 */

import {
  Button,
  Dropdown,
  Field,
  Menu,
  MenuButton,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Option,
  tokens,
} from "@fluentui/react-components";
import { type JSX, useMemo, useState } from "react";
import { usePermissions } from "@/app/auth";
import {
  ChoiceToggle,
  EmptyState,
  type ExploreState,
  ExploreTemplate,
  emptyExploreState,
  TemplateCard,
} from "@/app/components/entity";
import { ExperimentRunsTable } from "@/app/renderers/experiment/ExperimentRunsTable";
import {
  exploreFacets,
  exploreItems,
  groupLabelOf,
  type RunExploreItem,
  runColors,
  STATUS_FACET,
  scalarMetrics,
  scalarPlot,
} from "@/app/renderers/experiment/experimentExploreModel";
import {
  axesLedBy,
  matchesParameter,
  parameterFilterOf,
  varyingAxes,
} from "@/app/renderers/experiment/experimentRuns";
import { RunScalarChart } from "@/app/renderers/experiment/RunScalarChart";
import { RunSeriesChart } from "@/app/renderers/experiment/RunSeriesChart";
import { seriesKeys } from "@/app/renderers/experiment/runSeriesModel";
import { MAX_SERIES_RUNS, useRunSeries } from "@/app/renderers/experiment/useRunSeries";
import { keyMetric } from "@/app/renderers/run/runCompare";
import { formatFigure } from "@/app/renderers/run/runStory";
import { useRunSiblings } from "@/app/renderers/run/useRunSiblings";
import { filterRuns } from "@/app/runs/runsFilter";
import { runLabel } from "@/app/runs/runTitle";
import { applyPlanned } from "@/app/runs/SelectionActions";
import { planSelection, type SelectionPlan } from "@/app/runs/selectionVerbs";
import { STATUS } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";

const useLayoutStyles = makeStyles({
  pick: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
    gap: tokens.spacingHorizontalS,
  },
  dropdown: {
    minWidth: "0",
  },
  toggle: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  note: {
    margin: "0",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
  },
});

/** The Color choice that is no parameter: every run in its own colour. */
const BY_RUN = "\u0000run";
/** The Value choice that clears it. */
const ALL = "\u0000all";
/** Series cards shown before the rest are asked for. */
const SERIES_PAGE = 4;

type View = "table" | "plots";

const VERBS: readonly { key: keyof SelectionPlan; label: string; past: string }[] = [
  { key: "resume", label: "Resume", past: "resumed" },
  { key: "start", label: "Start", past: "started" },
  { key: "rerun", label: "Rerun", past: "rerun" },
  { key: "cancel", label: "Cancel", past: "cancelled" },
];

export interface ExperimentRunsProps {
  runs: readonly RunSummary[];
  experimentId: string;
  /** The filter text in the URL (`status:failed,interrupted`). */
  filter: string;
  onFilterChange: (next: string) => void;
  /** The chosen parameter and value in the URL; null value is All. */
  parameter: string | null;
  value: string | null;
  onParameterChange: (parameter: string | null, value: string | null) => void;
  onNewRun: () => void;
  onPreview: (run: RunSummary) => void;
  onOpen: (run: RunSummary, background?: boolean) => void;
  compareDisabledReason: string | null;
  onCompare: (runs: readonly RunSummary[]) => void;
  onChanged: () => void;
}

const Note = ({ children }: { children: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <p className={layoutStyles.note}>{children}</p>;
};

/** Compare and the lifecycle verbs, for the runs left ticked in the list. */
const TickedRunActions = ({
  runs,
  compareDisabledReason,
  onCompare,
  onChanged,
}: {
  runs: readonly RunSummary[];
  compareDisabledReason: string | null;
  onCompare: (runs: readonly RunSummary[]) => void;
  onChanged: () => void;
}): JSX.Element => {
  const { writeDeniedReason } = usePermissions();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => planSelection([...runs]), [runs]);
  const verbs = VERBS.filter((verb) => plan[verb.key].length > 0);
  const apply = async (verb: (typeof VERBS)[number]): Promise<void> => {
    const count = plan[verb.key].length;
    const ok = await confirm({
      title: `${verb.label} ${count} ${count === 1 ? "run" : "runs"}?`,
      description: `Applies to the ${count === 1 ? "run" : "runs"} ticked in the list that can be ${verb.past}.`,
      confirmLabel: `${verb.label} ${count}`,
      destructive: verb.key === "cancel",
    });
    if (!ok) return;
    setBusy(true);
    await applyPlanned(plan[verb.key], `${count} ${verb.past}`);
    setBusy(false);
    onChanged();
  };
  return (
    <>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <MenuButton size="small" disabled={runs.length === 0}>
            {runs.length} ticked
          </MenuButton>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem
              disabled={compareDisabledReason !== null}
              title={compareDisabledReason ?? undefined}
              onClick={() => onCompare(runs)}
            >
              Compare {runs.length}
            </MenuItem>
            {verbs.length > 0 ? <MenuDivider /> : null}
            {verbs.map((verb) => (
              <MenuItem
                key={verb.key}
                disabled={busy || Boolean(writeDeniedReason)}
                title={writeDeniedReason ?? undefined}
                onClick={() => void apply(verb)}
              >
                {verb.label} {plan[verb.key].length}…
              </MenuItem>
            ))}
          </MenuList>
        </MenuPopover>
      </Menu>
      {dialog}
    </>
  );
};

/** The plotted runs' metric series, read from their files once asked for. */
const SeriesCards = ({
  runs,
  plotted,
  colors,
}: {
  runs: readonly RunSummary[];
  plotted: readonly RunExploreItem[];
  colors: ReadonlyMap<string, string>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const [asked, setAsked] = useState(false);
  const [shown, setShown] = useState(SERIES_PAGE);
  const sources = useMemo(() => {
    const byId = new Map(runs.map((run) => [run.id, run]));
    return plotted.flatMap((item) => {
      const run = byId.get(item.id);
      return run ? [{ run, label: item.label, color: colors.get(item.id) ?? "" }] : [];
    });
  }, [runs, plotted, colors]);
  const series = useRunSeries(sources, asked);
  const keys = useMemo(() => seriesKeys(series.runs), [series.runs]);
  const reading = Math.min(sources.length, MAX_SERIES_RUNS);

  if (!asked) {
    return (
      <TemplateCard title="Series" readout="from each run's metric files">
        <div className={layoutStyles.row}>
          <Note>
            {`Overlaying series reads the files of ${reading} ${reading === 1 ? "run" : "runs"} in the browser.`}
          </Note>
          <Button size="small" disabled={sources.length === 0} onClick={() => setAsked(true)}>
            Read series
          </Button>
        </div>
      </TemplateCard>
    );
  }
  const caveats = [
    series.pending > 0 ? `reading ${series.pending}` : null,
    series.failed > 0 ? `${series.failed} unreadable` : null,
    series.skipped > 0 ? `${series.skipped} not read` : null,
  ].filter(Boolean);
  if (keys.length === 0) {
    return (
      <TemplateCard title="Series" readout={caveats.join(" · ") || undefined}>
        <Note>
          {series.pending > 0
            ? "Reading the runs' metric files…"
            : "No metric reader claims a file with a series in these runs."}
        </Note>
      </TemplateCard>
    );
  }
  return (
    <>
      {keys.slice(0, shown).map((entry) => (
        <TemplateCard
          key={entry.key}
          title={entry.key}
          readout={[
            `by step · ${entry.runs} ${entry.runs === 1 ? "run" : "runs"}`,
            ...caveats,
          ].join(" · ")}
        >
          <RunSeriesChart runs={series.runs} seriesKey={entry.key} />
        </TemplateCard>
      ))}
      {keys.length > shown ? (
        <TemplateCard title="More series" readout={`${keys.length - shown} not shown`}>
          <Button size="small" onClick={() => setShown(shown + SERIES_PAGE)}>
            Show {Math.min(SERIES_PAGE, keys.length - shown)} more
          </Button>
        </TemplateCard>
      ) : null}
    </>
  );
};

export const ExperimentRuns = ({
  runs,
  experimentId,
  filter,
  onFilterChange,
  parameter,
  value,
  onParameterChange,
  onNewRun,
  onPreview,
  onOpen,
  compareDisabledReason,
  onCompare,
  onChanged,
}: ExperimentRunsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const axes = useMemo(() => varyingAxes(runs), [runs]);
  const chosen = useMemo(() => parameterFilterOf(axes, parameter, value), [axes, parameter, value]);
  const narrowed = useMemo(
    () => runs.filter((run) => matchesParameter(run, chosen)),
    [runs, chosen],
  );
  const grouping = useMemo(() => axesLedBy(axes, chosen.axis), [axes, chosen.axis]);
  const items = useMemo(() => exploreItems(narrowed, grouping), [narrowed, grouping]);
  const facets = useMemo(
    () => exploreFacets(items, []).filter((facet) => facet.key === STATUS_FACET),
    [items],
  );
  const byId = useMemo(() => new Map(runs.map((run) => [run.id, run])), [runs]);
  // The filter text is read the way every Runs filter is (`status:`, `key:value`, `key>n`, words).
  const match = useMemo(
    () =>
      (item: RunExploreItem, query: string): boolean => {
        const run = byId.get(item.id);
        return run
          ? filterRuns(
              [
                {
                  id: run.id,
                  title: runLabel(run),
                  status: run.status,
                  parameters: run.parameters ?? {},
                },
              ],
              query,
            ).length > 0
          : false;
      },
    [byId],
  );

  // The URL holds the text; facets, ticks and folds are the panel's own until a new link.
  const [held, setHeld] = useState<{ filter: string; state: ExploreState }>({
    filter,
    state: emptyExploreState(),
  });
  const own = held.filter === filter ? held.state : emptyExploreState();
  const state: ExploreState = { ...own, query: filter };
  const changeState = (next: ExploreState): void => {
    setHeld({ filter: next.query, state: { ...next, query: next.query } });
    if (next.query !== filter) onFilterChange(next.query);
  };

  const [view, setView] = useState<View>("table");
  const [xPick, setXPick] = useState<string | null>(null);
  const [colorPick, setColorPick] = useState<string | null>(null);
  const xAxis = axes.find((axis) => axis.key === xPick) ?? grouping[0] ?? null;
  const colorKey = colorPick ?? grouping[1]?.key ?? BY_RUN;
  const colorAxis = axes.find((axis) => axis.key === colorKey) ?? null;
  const colors = useMemo(() => runColors(items, colorAxis), [items, colorAxis]);

  const { siblings, loading } = useRunSiblings(
    { id: "", experimentId },
    { results: runs.length > 0 && view === "plots" },
  );
  const results = useMemo(
    () => new Map(siblings.map((sibling) => [sibling.id, sibling.results ?? null])),
    [siblings],
  );
  const metric = useMemo(() => keyMetric({ results: null }, siblings), [siblings]);

  const axisChoices = axes.map((axis) => ({ value: axis.key, label: axis.key }));

  const parameterPick =
    axes.length > 0 ? (
      <div className={layoutStyles.pick}>
        <Field label="Parameter" size="small">
          <Dropdown
            appearance="underline"
            size="small"
            className={layoutStyles.dropdown}
            placeholder="Choose"
            value={chosen.axis?.key ?? ""}
            selectedOptions={chosen.axis ? [chosen.axis.key] : []}
            onOptionSelect={(_, data) => {
              if (data.optionValue) onParameterChange(data.optionValue, null);
            }}
          >
            {axes.map((axis) => (
              <Option key={axis.key} value={axis.key}>
                {axis.key}
              </Option>
            ))}
          </Dropdown>
        </Field>
        <Field label="Value" size="small">
          <Dropdown
            appearance="underline"
            size="small"
            className={layoutStyles.dropdown}
            disabled={chosen.axis === null}
            value={chosen.value ?? "All"}
            selectedOptions={[chosen.value ?? ALL]}
            onOptionSelect={(_, data) => {
              if (!chosen.axis || !data.optionValue) return;
              onParameterChange(
                chosen.axis.key,
                data.optionValue === ALL ? null : data.optionValue,
              );
            }}
          >
            <Option value={ALL}>All</Option>
            {(chosen.axis?.values ?? []).map((entry) => (
              <Option key={entry.token} value={entry.token}>
                {entry.token}
              </Option>
            ))}
          </Dropdown>
        </Field>
      </div>
    ) : undefined;

  return (
    <ExploreTemplate
      noun={["run", "runs"]}
      items={items}
      facets={facets}
      state={state}
      onStateChange={changeState}
      match={match}
      filters={parameterPick}
      groupLabel={groupLabelOf(grouping)}
      valueLabel={view === "plots" ? (metric ?? "status") : "status"}
      renderValue={(item) => {
        const result = view === "plots" && metric ? results.get(item.id)?.[metric] : undefined;
        return typeof result === "number" ? formatFigure(result) : STATUS[item.status].word;
      }}
      swatchOf={view === "plots" ? (item) => colors.get(item.id) : undefined}
      onOpen={(item) => {
        const run = byId.get(item.id);
        if (run) onOpen(run);
      }}
      stageTitle={view === "table" ? "Table" : "Compare"}
      single={view === "table"}
      toolbar={
        <>
          {view === "plots" && xAxis && axes.length > 1 ? (
            <span className={layoutStyles.toggle}>
              X axis
              <ChoiceToggle
                label="X axis"
                value={xAxis.key}
                choices={axisChoices}
                onChange={setXPick}
              />
            </span>
          ) : null}
          {view === "plots" && axes.length > 0 ? (
            <span className={layoutStyles.toggle}>
              Color
              <ChoiceToggle
                label="Color"
                value={colorAxis?.key ?? BY_RUN}
                choices={[...axisChoices, { value: BY_RUN, label: "each run" }]}
                onChange={setColorPick}
              />
            </span>
          ) : null}
          <ChoiceToggle
            label="Show runs as"
            value={view}
            choices={[
              { value: "table", label: "Table" },
              { value: "plots", label: "Plots" },
            ]}
            onChange={setView}
          />
        </>
      }
    >
      {(plotted, shown) => {
        if (view === "table") {
          const shownRuns = shown.flatMap((item) => byId.get(item.id) ?? []);
          if (runs.length > 0 && shownRuns.length === 0) {
            return (
              <EmptyState
                title="No run matches these filters."
                action={
                  <Button
                    onClick={() => {
                      changeState(emptyExploreState());
                      onParameterChange(null, null);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            );
          }
          return (
            <ExperimentRunsTable
              runs={shownRuns}
              experimentId={experimentId}
              filter=""
              showFilter={false}
              onFilterChange={onFilterChange}
              onNewRun={onNewRun}
              onPreview={onPreview}
              onOpen={onOpen}
              compareDisabledReason={compareDisabledReason}
              onCompare={onCompare}
              onChanged={onChanged}
            />
          );
        }
        const ticked = plotted.flatMap((item) => byId.get(item.id) ?? []);
        if (runs.length === 0) {
          return (
            <TemplateCard title="Results">
              <Note>No runs yet. New run or Sweep from the editor actions.</Note>
            </TemplateCard>
          );
        }
        const metrics = scalarMetrics(plotted, results);
        return (
          <>
            <TemplateCard title="Ticked runs" readout="Compare, resume, rerun or cancel them">
              <TickedRunActions
                runs={ticked}
                compareDisabledReason={compareDisabledReason}
                onCompare={onCompare}
                onChanged={onChanged}
              />
            </TemplateCard>
            {metrics.length === 0 ? (
              <TemplateCard title="Results">
                <Note>
                  {loading
                    ? "Reading the runs' results…"
                    : plotted.length === 0
                      ? "No run is ticked."
                      : "None of the plotted runs reported a scalar result."}
                </Note>
              </TemplateCard>
            ) : (
              metrics.map((name) => {
                const plot = scalarPlot(plotted, results, name, xAxis, axes, colors);
                const across = xAxis ? `across ${xAxis.key}` : "by run";
                return (
                  <TemplateCard
                    key={name}
                    title={name}
                    readout={`${across}${colorAxis ? ` · colour ${colorAxis.key}` : ""}${
                      plot.missing > 0 ? ` · ${plot.missing} without a value` : ""
                    }`}
                  >
                    <RunScalarChart
                      plot={plot}
                      label={`${name} ${across}`}
                      onPick={(runId) => {
                        const run = byId.get(runId);
                        if (run) onPreview(run);
                      }}
                    />
                  </TemplateCard>
                );
              })
            )}
            <SeriesCards runs={runs} plotted={plotted} colors={colors} />
          </>
        );
      }}
    </ExploreTemplate>
  );
};
