/**
 * Run Metrics: the shared `ExploreTemplate` with one item per metric the
 * attempt exposes. Scalars come from the attempt's results; series are read in
 * the browser by the contributed metric readers (the same query MolPlot's view
 * uses, so the two share one read). Ticked series plot against step; a ticked
 * scalar result sits beside the same result of the run's replicates. The
 * contributed view that draws the metrics in full stays a tab of its own;
 * Metrics opens it.
 */

import { Button, makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { DataLineRegular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import type { ExecutionOutputsResponse } from "@/api/generated/models/ExecutionOutputsResponse";
import {
  CompareBarsChart,
  type ExploreState,
  ExploreTemplate,
  TemplateCard,
} from "@/app/components/entity";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import type { ComparedRun } from "@/app/renderers/run/runCompare";
import {
  defaultMetricState,
  type MetricItem,
  metricFacets,
  metricItems,
  metricValue,
  type Replicates,
  replicateBars,
  replicatesOf,
} from "@/app/renderers/run/runMetrics";
import { useRunSiblings } from "@/app/renderers/run/useRunSiblings";
import { runLabel } from "@/app/runs/runTitle";
import { journalRefetchInterval, runKeys } from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import type { PanelModel } from "@/plugins/molplot/figure-model";
import { axisLabelExpr, DEFAULT_STYLE, panelRows, showsRaw } from "@/plugins/molplot/panel-data";
import { PANEL_HEIGHT, seriesSpec } from "@/plugins/molplot/panel-spec";
import { readExecutionMetrics } from "@/plugins/molplot/read-metrics";
import { STEP_INTERVAL } from "@/plugins/molplot/resolution";
import { PALETTE } from "@/plugins/molplot/scalar-series";

const useLayoutStyles = makeStyles({
  figure: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalS,
    margin: "0",
  },
  value: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground1,
  },
  unit: {
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
  note: {
    gridColumn: "1 / -1",
    margin: "0",
    ...shorthands.border(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
});

export interface RunMetricsProps {
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  /** That attempt's outputs: its results are the scalar metrics. */
  outputs: ExecutionOutputsResponse | null;
  /** The contributed view that draws this attempt's metrics in full, when one applies. */
  plotView?: { label: string; onOpen: () => void } | null;
  onPreviewRun?: (runId: string) => void;
}

const SERIES_OPTIONS = {
  height: PANEL_HEIGHT,
  time: false,
  log: false,
  yLabels: axisLabelExpr(DEFAULT_STYLE),
  raw: showsRaw(DEFAULT_STYLE),
};
const SERIES_SPEC_KEY = JSON.stringify(SERIES_OPTIONS);

/** One series against step, drawn by MolPlot's own panel spec and defaults. */
const SeriesCard = ({ item, color }: { item: MetricItem; color: string }): JSX.Element | null => {
  const series = item.series;
  const data = useMemo(() => {
    if (!series) return { rows: [] };
    const panel: PanelModel = {
      id: item.id,
      title: item.label,
      unit: item.unit,
      note: null,
      normalised: false,
      lines: [{ id: item.id, label: item.label, color, dash: 0, series }],
    };
    return { rows: panelRows(panel, DEFAULT_STYLE) };
  }, [item, series, color]);
  if (!series) return null;
  return (
    <TemplateCard
      title={item.label}
      readout={[item.unit, `${metricValue(item)} by step`, item.source].filter(Boolean).join(" · ")}
    >
      <OverviewChart
        label={`${item.label}${item.unit ? ` (${item.unit})` : ""} by step`}
        spec={(palette) => seriesSpec(palette, SERIES_OPTIONS)}
        specKey={SERIES_SPEC_KEY}
        data={data}
        height={PANEL_HEIGHT}
      />
    </TemplateCard>
  );
};

/** One scalar: beside its replicates when they report it, else the value alone. */
const ScalarCard = ({
  item,
  self,
  replicates,
  onPreviewRun,
}: {
  item: MetricItem;
  self: ComparedRun;
  replicates: Replicates | null;
  onPreviewRun?: (runId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const bars = useMemo(() => replicateBars(item, self, replicates), [item, self, replicates]);
  if (bars && replicates) {
    return (
      <TemplateCard
        title={item.label}
        readout={`across ${replicates.axisKey} · ${bars.length} runs`}
      >
        <CompareBarsChart
          bars={bars}
          baseline={typeof item.value === "number" ? item.value : null}
          label={`${item.label} of this run and the runs that differ only in ${replicates.axisKey}`}
          onPick={(key) => {
            if (key !== self.id) onPreviewRun?.(key);
          }}
        />
      </TemplateCard>
    );
  }
  return (
    <TemplateCard title={item.label} readout={item.source}>
      <p className={layoutStyles.figure}>
        <span className={layoutStyles.value}>{metricValue(item)}</span>
        {item.unit ? <span className={layoutStyles.unit}>{item.unit}</span> : null}
      </p>
    </TemplateCard>
  );
};

const Note = ({ children }: { children: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <p className={layoutStyles.note}>{children}</p>;
};

export const RunMetrics = ({
  run,
  attempt,
  outputs,
  plotView,
  onPreviewRun,
}: RunMetricsProps): JSX.Element => {
  const executionId = attempt?.executionId ?? "";
  // The key and the read MolPlot's view uses: one parse serves both.
  const metrics = useQuery({
    queryKey: runKeys.metrics(run.projectId, run.experimentId, run.id, executionId),
    queryFn: () =>
      readExecutionMetrics(
        { projectId: run.projectId, experimentId: run.experimentId, runId: run.id, executionId },
        { stepInterval: STEP_INTERVAL },
      ),
    enabled: attempt !== null,
    refetchInterval: journalRefetchInterval(attempt?.status),
    refetchIntervalInBackground: false,
  });
  const results = outputs?.results as Record<string, unknown> | undefined;
  const items = useMemo(
    () => metricItems(results, metrics.data?.sources ?? []),
    [results, metrics.data],
  );
  const facets = useMemo(() => metricFacets(items), [items]);
  const colors = useMemo(
    () =>
      new Map(
        items
          .filter((item) => item.kind === "series")
          .map((item, index) => [item.id, PALETTE[index % PALETTE.length] as string]),
      ),
    [items],
  );
  // Until the viewer touches the panel: every scalar, and the first few series.
  const [chosen, setChosen] = useState<ExploreState | null>(null);
  const state = useMemo(() => chosen ?? defaultMetricState(items), [chosen, items]);

  const { siblings } = useRunSiblings(run, { results: true });
  const self = useMemo(
    (): ComparedRun => ({
      id: run.id,
      title: runLabel(run),
      parameters: run.parameters ?? {},
      status: attempt?.status ?? "pending",
      results: results ?? null,
    }),
    [run, attempt?.status, results],
  );
  const replicates = useMemo(() => replicatesOf(self, siblings), [self, siblings]);

  const failures = (metrics.data?.sources ?? []).filter((source) => source.error);
  const readError = metrics.error
    ? metrics.error instanceof Error
      ? metrics.error.message
      : String(metrics.error)
    : null;

  return (
    <ExploreTemplate
      noun={["metric", "metrics"]}
      items={items}
      facets={facets}
      state={state}
      onStateChange={setChosen}
      groupLabel="kind"
      valueLabel="value"
      renderValue={metricValue}
      swatchOf={(item) => colors.get(item.id)}
      toolbar={
        plotView ? (
          <Button size="small" icon={<DataLineRegular />} onClick={plotView.onOpen}>
            Open in {plotView.label}
          </Button>
        ) : null
      }
    >
      {(plotted) => (
        <>
          {attempt === null ? (
            <Note>No attempt yet: a run reports metrics once it runs.</Note>
          ) : null}
          {attempt !== null && metrics.isPending ? (
            <Note>Reading the attempt's metric files…</Note>
          ) : null}
          {readError ? (
            <Note>{`The attempt's metric files could not be read: ${readError}`}</Note>
          ) : null}
          {failures.map((source) => (
            <Note key={source.path}>{`${source.path} could not be read: ${source.error}`}</Note>
          ))}
          {attempt !== null && !metrics.isPending && !readError && items.length === 0 ? (
            <Note>{`${attempt.executionId} reported no results and wrote no metric file a reader claims.`}</Note>
          ) : null}
          {items.length > 0 && plotted.length === 0 ? (
            <Note>Nothing ticked. Tick a metric to draw it.</Note>
          ) : null}
          {plotted.map((item) =>
            item.series ? (
              <SeriesCard
                key={item.id}
                item={item}
                color={colors.get(item.id) ?? (PALETTE[0] as string)}
              />
            ) : (
              <ScalarCard
                key={item.id}
                item={item}
                self={self}
                replicates={replicates}
                onPreviewRun={onPreviewRun}
              />
            ),
          )}
        </>
      )}
    </ExploreTemplate>
  );
};
