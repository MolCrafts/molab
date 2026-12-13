/**
 * Experiment Overview: the shared Overview template with runs as its children.
 * Level 2 is one verdict line — the runs' worst latest status, "1 failed · 1
 * interrupted of 12 runs", what is still active — whose counts open Runs
 * filtered to them. Then the headline tiles, the three gauges (Success, In
 * flight, Duration) and two charts (the outcome by a swept parameter or by
 * task, and the key result on the swept axis); a two-parameter sweep adds its
 * status grid. Then when the runs ran, the latest runs beside what needs
 * attention and the experiment's definition. An experiment with no runs says
 * what is missing.
 */
import { Button, Link, makeStyles, tokens } from "@fluentui/react-components";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ChoiceToggle,
  DataTable,
  type DataTableColumn,
  formatSpan,
  GaugeSection,
  MixChart,
  OverviewTemplate,
  ParamChip,
  Schedule,
  StatusGlyphLegend,
  SweepChart,
} from "@/app/components/entity";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { Gauges, Verdict } from "@/app/dashboard/scopeGauges";
import type { PreviewTarget } from "@/app/preview/target";
import { varyingParameterKeys } from "@/app/renderers/entityWorkbenchData";
import {
  attentionItems,
  definitionOf,
  overviewTiles,
  type RunListRow,
  runListRows,
  scheduleItems,
} from "@/app/renderers/experiment/experimentOverviewModel";
import { varyingAxes } from "@/app/renderers/experiment/experimentRuns";
import {
  declaredCellCount,
  experimentVerdict,
  outcomeByParameter,
} from "@/app/renderers/experiment/experimentStory";
import { RunStatusHeatmap } from "@/app/renderers/experiment/RunStatusHeatmap";
import { heatmapLayout } from "@/app/renderers/experiment/runHeatmap";
import { useTaskOutcome } from "@/app/renderers/experiment/useTaskOutcome";
import { experimentSweep, keyMetric } from "@/app/renderers/run/runCompare";
import { useRunSiblings } from "@/app/renderers/run/useRunSiblings";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { experimentWorkflowLabel } from "@/app/state/api";
import { statusWord } from "@/app/status/vocabulary";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { formatDateTime } from "@/lib/datetime";

const useLayoutStyles = makeStyles({
  grid: {
    display: "grid",
    minWidth: "0",
    columnGap: "48px",
    rowGap: tokens.spacingVerticalXXXL,
    "@media (width >= 64rem)": {
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
  },
  chartsText: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  statusGlyphLegend: {
    paddingTop: tokens.spacingVerticalL,
  },
  dashboard: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingVerticalXXL,
  },
  schedule: {
    maxHeight: "20rem",
    overflow: "auto",
  },
  mono: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  quiet: {
    color: tokens.colorNeutralForeground2,
  },
  number: {
    fontVariantNumeric: "tabular-nums",
  },
  status: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  more: {
    paddingTop: tokens.spacingVerticalS,
  },
});

const TASK_AXIS = "\u0000task";
const RUN_WORDING = { unit: ["run", "runs"] } as const;
const TASK_WORDING = { unit: ["task", "tasks"] } as const;
/** Rows the Overview lists before it hands over to the Runs view. */
const LISTED_RUNS = 7;
/** Constant parameters named before the rest are counted. */
const LISTED_CONSTANTS = 8;

export interface ExperimentOverviewProps {
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  /** The same runs as the workspace inventory has them (attempt rows), for the gauges. */
  rows: readonly WorkspaceRunRow[];
  /** The rows are a truncated page. */
  partial: boolean;
  hasWorkflow: boolean;
  /** The workflow's tasks in order, when its graph is known. */
  taskLabels?: readonly string[];
  /** Switch to the Runs view, filtered (`status:failed`, `<parameter>:<value>`). */
  onOpenRuns: (filter?: string) => void;
  onPreviewRun: (runId: string) => void;
  onOpenRun: (runId: string) => void;
  previewTargetOf: (runId: string) => PreviewTarget;
  onOpenWorkflow: () => void;
  onNewRun: () => void;
}

const Quiet = ({ children }: { children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={layoutStyles.quiet}>{children}</span>;
};

/** A revision id short enough for a row; the whole id is in its title. */
const shortId = (id: string): string => {
  const body = id.includes(":") ? id.slice(id.indexOf(":") + 1) : id;
  return body.length > 12 ? body.slice(0, 12) : body;
};

const useListColumns = (): DataTableColumn<RunListRow>[] => {
  const layoutStyles = useLayoutStyles();
  return [
    {
      key: "run",
      header: "Run",
      cell: (row) => (
        <span className={layoutStyles.mono} title={row.title}>
          {row.title}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <span className={layoutStyles.status}>
          <StatusBadge status={row.status} />
          {statusWord(row.status)}
        </span>
      ),
    },
    {
      key: "attempt",
      header: "Attempt",
      cell: (row) =>
        row.attempt === null ? (
          <Quiet>—</Quiet>
        ) : (
          <span
            className={layoutStyles.mono}
            title={row.retried ? "Not the first attempt of this run" : undefined}
          >
            {row.attempt}
            {row.retried ? " · retried" : ""}
          </span>
        ),
    },
    {
      key: "started",
      header: "Started",
      cell: (row) => (
        <span className={layoutStyles.number} title={row.startedAt ?? undefined}>
          {formatDateTime(row.startedAt)}
        </span>
      ),
    },
    {
      key: "duration",
      header: "Duration",
      align: "right",
      cell: (row) => (
        <span className={layoutStyles.number}>
          {row.seconds === null ? "—" : formatSpan(row.seconds)}
        </span>
      ),
    },
  ];
};

/** Outcome by a swept parameter or by task, and the key result on the swept axis. */
const Charts = ({
  experiment,
  runs,
  onOpenRuns,
  onPreviewRun,
}: {
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  onOpenRuns: (filter?: string) => void;
  onPreviewRun: (runId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // Numeric swept axes first (the one with most values leads), then words.
  const axes = useMemo(() => {
    const keys = varyingParameterKeys(runs.map((run) => ({ parameters: run.parameters ?? {} })));
    const numeric = (key: string): number =>
      runs.every((run) => typeof (run.parameters?.[key] ?? 0) === "number") ? 1 : 0;
    const distinct = (key: string): number =>
      new Set(runs.map((run) => JSON.stringify(run.parameters?.[key]))).size;
    return [...keys].sort(
      (left, right) =>
        numeric(right) - numeric(left) ||
        distinct(right) - distinct(left) ||
        left.localeCompare(right),
    );
  }, [runs]);
  // `?by=task` (a task Preview's “Outcome in runs”, L06) opens the outcome by task.
  const [searchParams] = useSearchParams();
  const asked = searchParams.get("by");
  const [picked, setPicked] = useState<string | null>(asked === "task" ? TASK_AXIS : asked);
  const axis =
    picked && (picked === TASK_AXIS || axes.includes(picked)) ? picked : (axes[0] ?? TASK_AXIS);
  const tasks = useTaskOutcome(runs, axis === TASK_AXIS);
  const groups = useMemo(
    () =>
      axis === TASK_AXIS
        ? tasks.groups
        : outcomeByParameter(
            runs.map((run) => ({ id: run.id, status: run.status, parameters: run.parameters })),
            axis,
          ),
    [axis, runs, tasks.groups],
  );
  const { siblings, loading } = useRunSiblings(
    { id: "", experimentId: experiment.id },
    { results: true },
  );
  const sweep = useMemo(() => {
    const metric = keyMetric({ results: null }, siblings);
    return experimentSweep(siblings, metric);
  }, [siblings]);
  const choices = [
    ...axes.map((key) => ({ value: key, label: key })),
    { value: TASK_AXIS, label: "task" },
  ];
  return (
    <div className={layoutStyles.grid}>
      <GaugeSection
        title="Outcome"
        readout={
          axis === TASK_AXIS ? "latest attempt of each run, by task" : "latest attempt of each run"
        }
        control={
          choices.length > 1 ? (
            <ChoiceToggle label="Outcome by" value={axis} choices={choices} onChange={setPicked} />
          ) : undefined
        }
      >
        {groups.length === 0 ? (
          <p className={layoutStyles.chartsText}>
            {axis === TASK_AXIS ? "No attempt has recorded tasks yet." : "No runs yet."}
          </p>
        ) : (
          <>
            <MixChart
              groups={groups}
              label={axis === TASK_AXIS ? "Outcome by task" : `Outcome by ${axis}`}
              wording={axis === TASK_AXIS ? TASK_WORDING : RUN_WORDING}
              onPick={
                axis === TASK_AXIS
                  ? undefined
                  : (id) => {
                      const value = (() => {
                        try {
                          return JSON.parse(id) as unknown;
                        } catch {
                          return undefined;
                        }
                      })();
                      if (value !== undefined) onOpenRuns(`${axis}:${String(value)}`);
                    }
              }
            />
            <StatusGlyphLegend className={layoutStyles.statusGlyphLegend} />
          </>
        )}
      </GaugeSection>
      {sweep ? (
        <GaugeSection
          title={`${sweep.metric} across ${sweep.axisKey}`}
          readout={`${sweep.siblingsWithResult} runs with a result`}
        >
          <SweepChart
            points={sweep.points}
            selfSeries={null}
            label={`${sweep.metric} of every run across ${sweep.axisKey}`}
            onPick={onPreviewRun}
          />
        </GaugeSection>
      ) : loading ? null : (
        <GaugeSection title="Key result">
          <p className={layoutStyles.chartsText}>
            No run reported a numeric result on a swept parameter yet.
          </p>
        </GaugeSection>
      )}
    </div>
  );
};

export const ExperimentOverview = ({
  experiment,
  runs,
  rows,
  partial,
  hasWorkflow,
  taskLabels = [],
  onOpenRuns,
  onPreviewRun,
  onOpenRun,
  previewTargetOf,
  onOpenWorkflow,
  onNewRun,
}: ExperimentOverviewProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const columns = useListColumns();
  const verdict = useMemo(
    () =>
      experimentVerdict(
        runs.map((run) => ({
          id: run.id,
          status: run.status,
          parameters: run.parameters,
          errorMessage: run.errorMessage,
        })),
        { declaredCells: declaredCellCount(experiment.parameterSpace) },
      ),
    [runs, experiment.parameterSpace],
  );
  const axes = useMemo(() => varyingAxes(runs), [runs]);
  const tiles = useMemo(
    () => overviewTiles(runs, axes, experiment.parameterSpace),
    [runs, axes, experiment.parameterSpace],
  );
  const listRows = useMemo(() => runListRows(runs), [runs]);
  const attention = useMemo(() => attentionItems(runs), [runs]);
  const definition = useMemo(() => definitionOf(runs, axes), [runs, axes]);
  const grid = useMemo(() => {
    const [first, second] = axes;
    return axes.length === 2 && first && second ? heatmapLayout(runs, first, second) : null;
  }, [runs, axes]);
  const timeline = useMemo(
    () =>
      scheduleItems(runs).map((item) => ({
        ...item,
        render: (children: ReactNode) => (
          <Link
            as="button"
            appearance="subtle"
            aria-label={`Open run ${item.label}`}
            onClick={() => onOpenRun(item.id)}
          >
            {children}
          </Link>
        ),
      })),
    [runs, onOpenRun],
  );

  const listed = listRows.slice(0, LISTED_RUNS);
  const constants = definition.constant.slice(0, LISTED_CONSTANTS);
  const workflowName = experimentWorkflowLabel(experiment);

  return (
    <OverviewTemplate
      label="Experiment overview"
      lead={runs.length > 0 ? <Verdict verdict={verdict} onOpenRuns={onOpenRuns} /> : undefined}
      tiles={tiles.map((tile) => ({
        ...tile,
        onSelect: tile.key === "status" && runs.length > 0 ? () => onOpenRuns() : undefined,
      }))}
      empty={
        runs.length === 0 ? (
          <EmptyState
            title="No runs yet"
            action={
              <Button appearance="primary" onClick={hasWorkflow ? onNewRun : onOpenWorkflow}>
                {hasWorkflow ? "New run" : "Open workflow"}
              </Button>
            }
          />
        ) : undefined
      }
      dashboard={
        <div className={layoutStyles.dashboard}>
          <Gauges
            showRunDetails
            runs={runs}
            rows={rows}
            partial={partial}
            onOpenRuns={onOpenRuns}
          />
          <Charts
            experiment={experiment}
            runs={runs}
            onOpenRuns={onOpenRuns}
            onPreviewRun={onPreviewRun}
          />
        </div>
      }
      structure={
        grid
          ? {
              readout: `${grid.rowKey} × ${grid.columnKey}`,
              children: <RunStatusHeatmap layout={grid} onOpen={onPreviewRun} />,
            }
          : undefined
      }
      timeline={{
        readout: "latest attempt of each run",
        children: (
          <div className={layoutStyles.schedule}>
            <Schedule
              items={timeline}
              empty={<p className={layoutStyles.chartsText}>No run has started yet.</p>}
            />
          </div>
        ),
      }}
      list={{
        title: "Runs",
        readout: `${listRows.length} · latest first`,
        action: (
          <Link as="button" onClick={() => onOpenRuns()}>
            Compare in Runs
          </Link>
        ),
        children: (
          <>
            <DataTable
              columns={columns}
              data={listed}
              getRowKey={(row) => row.id}
              getRowLabel={(row) => `${row.title} · ${statusWord(row.status)}`}
              getRowPreview={(row) => previewTargetOf(row.id)}
              onRowActivate={(row) => onOpenRun(row.id)}
              empty={<Quiet>No runs</Quiet>}
            />
            {listRows.length > listed.length ? (
              <div className={layoutStyles.more}>
                <Link as="button" onClick={() => onOpenRuns()}>
                  Show all {listRows.length}
                </Link>
              </div>
            ) : null}
          </>
        ),
      }}
      attention={attention.map((item) => ({
        ...item,
        onSelect: () => onOpenRun(item.key),
      }))}
      definition={{
        rows: [
          {
            key: "varies",
            label: "Varies",
            value:
              definition.varies.length === 0 ? (
                <Quiet>nothing</Quiet>
              ) : (
                definition.varies.map((axis) => (
                  <ParamChip key={axis.key} name={axis.key} value={`${axis.count} values`} />
                ))
              ),
          },
          {
            key: "constant",
            label: "Constant",
            value:
              constants.length === 0 ? (
                <Quiet>nothing</Quiet>
              ) : (
                <>
                  {constants.map((parameter) => (
                    <ParamChip key={parameter.key} name={parameter.key} value={parameter.value} />
                  ))}
                  {definition.constant.length > constants.length ? (
                    <Quiet>+{definition.constant.length - constants.length}</Quiet>
                  ) : null}
                </>
              ),
          },
          {
            key: "workflow",
            label: "Workflow",
            value:
              workflowName || taskLabels.length > 0 ? (
                <span className={layoutStyles.mono} title={taskLabels.join(" → ")}>
                  {[workflowName, taskLabels.join(" → ")].filter(Boolean).join(" · ")}
                </span>
              ) : (
                <Quiet>none bound</Quiet>
              ),
          },
          {
            key: "revision",
            label: "Revision",
            value:
              definition.revisions.length === 0 ? (
                <Quiet>—</Quiet>
              ) : definition.revisions.length === 1 ? (
                <span className={layoutStyles.mono} title={definition.revisions[0]}>
                  {shortId(definition.revisions[0] ?? "")}
                </span>
              ) : (
                `${definition.revisions.length} revisions`
              ),
          },
        ],
      }}
    />
  );
};
