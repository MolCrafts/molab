/**
 * Project Overview: the shared Overview template with experiments as its
 * children. The verdict over every run of the project — whose counts open the
 * workspace Runs filtered to this project — then headline tiles, the three
 * gauges, the outcome by experiment (a bar previews its experiment) and the
 * duration by experiment; when each experiment ran; the experiments themselves
 * beside what needs attention and the project's definition. A project with
 * nothing run says what to do first.
 */
import {
  Button,
  Link as FluentLink,
  makeStyles,
  Subtitle2,
  tokens,
} from "@fluentui/react-components";
import { CircleFilled, CircleRegular } from "@fluentui/react-icons";
import { Fragment, type JSX, type ReactNode, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  CopyButton,
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
  EMPTY_COPY,
  EmptyState,
  GaugeSection,
  MixChart,
  OverviewTemplate,
  quantile,
  Schedule,
  spanScale,
} from "@/app/components/entity";
import { durationSeriesBy } from "@/app/dashboard/dashboardWidgets";
import { Gauges } from "@/app/dashboard/scopeGauges";
import { runPath } from "@/app/entities/paths";
import {
  attentionOf,
  type ExperimentFacts,
  experimentSpansOf,
  overviewTilesOf,
  pendingTiles,
  projectFactsOf,
} from "@/app/renderers/project/projectModel";
import { outcomeByGroup, type ScopeRun, scopeVerdict } from "@/app/renderers/scopeStory";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary } from "@/app/types";
import { RelativeTime } from "@/components/RelativeTime";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration } from "@/lib/format";

const useLayoutStyles = makeStyles({
  project: {
    display: "grid",
    gap: tokens.spacingHorizontalXXL,
    alignItems: "start",
    maxWidth: "70rem",
    "@media (min-width: 120rem)": {
      maxWidth: "136rem",
      columnGap: `calc(2 * ${tokens.spacingHorizontalXXXL})`,
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    },
  },
  ranges: {
    display: "grid",
    gridTemplateColumns: "fit-content(45%) minmax(3rem, 1fr) max-content",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
    alignItems: "center",
    fontVariantNumeric: "tabular-nums",
  },
  experiment: { justifySelf: "start", textAlign: "start" },
  track: {
    position: "relative",
    height: tokens.spacingVerticalXS,
    backgroundColor: tokens.colorNeutralStroke2,
  },
  interval: {
    position: "absolute",
    insetBlock: 0,
    backgroundColor: tokens.colorNeutralForeground3,
  },
  median: {
    position: "absolute",
    top: "50%",
    transform: "translate(-50%, -50%)",
    width: tokens.strokeWidthThick,
    height: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralForeground1,
  },
  summary: { display: "grid", gap: tokens.spacingVerticalXXL },
  headline: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
  },
  active: { marginInlineStart: "auto", color: tokens.colorNeutralForeground2 },
  link: {
    color: tokens.colorBrandForegroundLink,
    flexBasis: "100%",
    paddingInlineStart: tokens.spacingHorizontalXXL,
  },
  charts: {
    display: "grid",
    gap: tokens.spacingHorizontalXXL,
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))",
    "@media (min-width: 120rem)": { gridTemplateColumns: "1fr" },
  },
  steps: { display: "grid", maxWidth: "32rem" },
  cellText: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
  cellStatus: {
    display: "inline-flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  quiet: {
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  mono: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  span: {
    display: "block",
    width: "100%",
    height: "auto",
    padding: "0",
    justifyContent: "stretch",
    textAlign: "start",
    fontWeight: tokens.fontWeightRegular,
  },
  step: {
    minHeight: "36px",
    borderBlockEndWidth: "1px",
    borderBlockEndColor: tokens.colorNeutralStroke2,
    borderBlockEndStyle: "solid",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
    '&[aria-current="step"]': {
      color: tokens.colorNeutralForeground1,
      fontWeight: tokens.fontWeightSemibold,
    },
  },
});

const RUN_WORDING = { unit: ["run", "runs"] } as const;

export interface ProjectOverviewProps {
  projectId: string;
  experiments: readonly ExperimentSummary[];
  /** Each run of the project with its latest status (from the run inventory). */
  runs: readonly ScopeRun[];
  /** The same runs as the workspace inventory has them (attempt rows), for gauges and durations. */
  rows: readonly WorkspaceRunRow[];
  partial: boolean;
  /** The run inventory has not answered yet. */
  loading: boolean;
  /** Documents in the project; null while the list is loading. */
  knowledgeCount: number | null;
  /** Project assets; null while the list is loading. */
  assetCount: number | null;
  /** The actions a row of the experiments list offers. */
  experimentActions?: (experimentId: string) => DataTableRowAction<ExperimentFacts>[];
  onOpenRuns: (filter?: string) => void;
  onOpenRun: (run: WorkspaceRunRow) => void;
  onPreviewExperiment: (experimentId: string) => void;
  onOpenExperiment: (experimentId: string) => void;
  newExperiment: ReactNode;
}

export const ProjectOverview = ({
  projectId,
  experiments,
  runs,
  rows,
  partial,
  loading,
  knowledgeCount,
  assetCount,
  experimentActions,
  onOpenRuns,
  onOpenRun,
  onPreviewExperiment,
  onOpenExperiment,
  newExperiment,
}: ProjectOverviewProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const named = useMemo(
    () => experiments.map((experiment) => ({ id: experiment.id, name: experiment.name })),
    [experiments],
  );
  const verdict = useMemo(() => scopeVerdict(runs, named), [runs, named]);
  const groups = useMemo(() => outcomeByGroup(runs, named), [runs, named]);

  const durations = useMemo(
    () =>
      durationSeriesBy(rows, "experiment").map((series) => {
        const seconds = series.points.map((point) => point.seconds).sort((a, b) => a - b);
        return {
          id: series.id,
          label: series.label,
          min: seconds[0],
          max: seconds[seconds.length - 1],
          median: quantile(seconds, 0.5),
        };
      }),
    [rows],
  );
  const axis = spanScale(durations.flatMap(({ min, max }) => [min, max]));
  const failed = rows.find((row) => row.id === verdict.attention[0]);
  const facts = useMemo(() => projectFactsOf(experiments, rows), [experiments, rows]);
  const spans = useMemo(() => experimentSpansOf(facts), [facts]);
  const attention = useMemo(
    () => attentionOf(rows, new Map(runs.map((run) => [run.id, run.errorMessage]))),
    [rows, runs],
  );

  const experimentColumns: DataTableColumn<ExperimentFacts>[] = [
    {
      key: "name",
      flexible: true,
      header: "Experiment",
      cell: (fact) => (
        <span className={layoutStyles.cellText} title={fact.name}>
          {fact.name}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (fact) => (
        <span className={layoutStyles.cellStatus}>
          <StatusIcon status={fact.status} />
        </span>
      ),
    },
    {
      key: "runs",
      header: "Runs",
      align: "right",
      cell: (fact) => <span className={layoutStyles.quiet}>{fact.runCount}</span>,
    },
    {
      key: "activity",
      header: "Last activity",
      align: "right",
      cell: (fact) => (
        <span className={layoutStyles.quiet}>
          <RelativeTime
            iso={fact.lastActivityAt === null ? null : new Date(fact.lastActivityAt).toISOString()}
          />
        </span>
      ),
    },
    {
      key: "wall",
      header: "Wall time",
      align: "right",
      cell: (fact) => (
        <span className={layoutStyles.quiet}>
          {fact.wallSeconds === null ? "—" : formatDuration(fact.wallSeconds)}
        </span>
      ),
    },
  ];

  const empty = loading ? (
    <WorkbenchOperationState
      kind="loading"
      density="compact"
      title="Loading runs…"
      skeletonRows={3}
    />
  ) : runs.length === 0 ? (
    <div className={layoutStyles.summary}>
      <EmptyState
        title={experiments.length ? "No runs" : "No experiments"}
        action={
          experiments[0] ? (
            <Button appearance="primary" onClick={() => onOpenExperiment(experiments[0].id)}>
              Open {experiments[0].name}
            </Button>
          ) : (
            newExperiment
          )
        }
      />
      {!experiments.length && (
        <ol className={layoutStyles.steps} aria-label="First steps">
          {["Create an experiment", "Add a workflow", "Start a run"].map((step, index) => (
            <li
              key={step}
              className={layoutStyles.step}
              aria-current={index === 0 ? "step" : undefined}
            >
              {index === 0 ? (
                <CircleFilled color={tokens.colorBrandForeground1} aria-hidden />
              ) : (
                <CircleRegular aria-hidden />
              )}
              {step}
            </li>
          ))}
        </ol>
      )}
    </div>
  ) : undefined;

  const dashboard = (
    <div className={layoutStyles.project}>
      <div className={layoutStyles.summary}>
        <div className={layoutStyles.headline}>
          <StatusIcon status={verdict.status} />
          <Subtitle2 as="h2">{verdict.subject}</Subtitle2>
          {verdict.aside && <span className={layoutStyles.active}>{verdict.aside}</span>}
          {failed && (
            <Link
              className={layoutStyles.link}
              to={runPath(failed.projectId, failed.experimentId, failed.id)}
            >
              {failed.experimentName} · {runLabel(failed)}
            </Link>
          )}
        </div>
        <Gauges
          runs={runs}
          rows={rows}
          partial={partial}
          onOpenRuns={onOpenRuns}
          label="Project gauges"
        />
      </div>
      <div className={layoutStyles.charts}>
        <GaugeSection title="Outcome by experiment">
          <MixChart
            groups={groups}
            label="Outcome by experiment"
            onPick={onPreviewExperiment}
            wording={RUN_WORDING}
          />
        </GaugeSection>
        {durations.length === 0 ? null : (
          <GaugeSection title="Duration by experiment">
            {durations.length ? (
              <div className={layoutStyles.ranges}>
                {durations.map(({ id, label, min, max, median }) => {
                  const description = `${label}: ${min.toLocaleString()} to ${max.toLocaleString()} seconds, median ${formatDuration(median)}`;
                  return (
                    <Fragment key={id}>
                      <FluentLink
                        appearance="subtle"
                        as="button"
                        className={layoutStyles.experiment}
                        onClick={() => onPreviewExperiment(id)}
                      >
                        {label}
                      </FluentLink>
                      <span
                        role="img"
                        aria-label={description}
                        title={description}
                        className={layoutStyles.track}
                      >
                        <span
                          className={layoutStyles.interval}
                          style={{
                            left: `${100 * axis.at(min)}%`,
                            width: `${100 * (axis.at(max) - axis.at(min))}%`,
                          }}
                        />
                        <span
                          className={layoutStyles.median}
                          style={{ left: `${100 * axis.at(median)}%` }}
                        />
                      </span>
                      <span>{formatDuration(median)}</span>
                    </Fragment>
                  );
                })}
              </div>
            ) : null}
          </GaugeSection>
        )}
      </div>
    </div>
  );

  return (
    <OverviewTemplate
      label="Project overview"
      // The headline verdict below is the status; it is not a tile again.
      tiles={
        loading
          ? pendingTiles().filter((tile) => tile.key !== "Status")
          : runs.length === 0
            ? []
            : overviewTilesOf(facts).filter((tile) => tile.key !== "status")
      }
      empty={empty}
      dashboard={dashboard}
      timeline={{
        readout: `${spans.length} ${spans.length === 1 ? "experiment" : "experiments"}`,
        children: (
          <Schedule
            items={spans.map((span) => ({
              ...span,
              render: (row: ReactNode) => (
                <Button
                  appearance="subtle"
                  aria-label={`Open experiment ${span.label}`}
                  onClick={() => onOpenExperiment(span.id)}
                  className={layoutStyles.span}
                >
                  {row}
                </Button>
              ),
            }))}
          />
        ),
      }}
      list={{
        title: "Experiments",
        readout: `${experiments.length}`,
        children: (
          <DataTable
            columns={experimentColumns}
            data={facts.experiments}
            getRowKey={(fact) => fact.id}
            getRowLabel={(fact) => `Experiment ${fact.name}`}
            onRowActivate={(fact) => onOpenExperiment(fact.id)}
            getRowPreview={(fact) => ({ kind: "experiment", projectId, experimentId: fact.id })}
            rowActions={experimentActions ? (fact) => experimentActions(fact.id) : undefined}
            empty={<EmptyState title={EMPTY_COPY.experiments.title} />}
          />
        ),
      }}
      attention={attention.map((item) => {
        const run = rows.find((row) => row.id === item.runId);
        return {
          key: item.key,
          title: item.title,
          reason: item.reason,
          status: item.status,
          onSelect: run ? () => onOpenRun(run) : undefined,
        };
      })}
      definition={{
        rows: [
          { key: "experiments", label: "Experiments", value: experiments.length },
          { key: "knowledge", label: "Knowledge", value: knowledgeCount ?? "…" },
          { key: "assets", label: "Assets", value: assetCount ?? "…" },
          {
            key: "id",
            label: "Id",
            value: (
              <>
                <span className={layoutStyles.mono} title={projectId}>
                  {projectId}
                </span>
                <CopyButton value={projectId} label="project id" />
              </>
            ),
          },
        ],
      }}
    />
  );
};
