import { makeStyles, tokens } from "@fluentui/react-components";
import { FailureMessage } from "@/components/FailureMessage";
/**
 * `<molab-metric-chart experiment=… y=… x=… by=… caption=…>` (L10): a metric
 * across a swept parameter, one line per value of `by`, drawn with the
 * experiment Overview's key-result spec (`sweepSpec`). A failed run is a ✗ in
 * the failure colour at its x. A click on a point previews its run.
 */

import { DataLineRegular } from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import { SWEEP_HEIGHT } from "@/app/components/entity/gauges/vega/chartSpecs";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { usePreview } from "@/app/preview/PreviewContext";
import type { RunSummary } from "@/app/types";
import type { DocComponentProps, DocComponentSpec } from "../context";
import { ComponentFrame, ComponentLoading, ComponentNotice } from "../frame";
import { runPreviewTarget, useDocExperiment, useRunResults } from "./docRuns";
import { metricChartData, metricSpec } from "./metricChartModel";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    height: "1.75rem",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingInline: tokens.spacingHorizontalM,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    marginLeft: "auto",
    flex: "none",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: "tabular-nums",
  },
  content: {
    paddingInline: tokens.spacingHorizontalM,
  },
  metricChartCaption: {
    paddingInline: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

const NAME = "molab-metric-chart";

const NO_RUNS: readonly RunSummary[] = [];

const Header = ({ title, aside }: { title: string; aside: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.row}>
      <span className={layoutStyles.label}>{title}</span>
      <span className={layoutStyles.caption}>{aside}</span>
    </div>
  );
};

export const MetricChart = ({ attrs }: DocComponentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { x, y, by, caption } = attrs;
  const preview = usePreview();
  const found = useDocExperiment(attrs.experiment);
  const runs = found?.runs ?? NO_RUNS;
  const yIsParameter = y ? runs.some((run) => y in (run.parameters ?? {})) : false;
  const results = useRunResults(found?.experiment.id ?? null, Boolean(y) && !yIsParameter);
  const data = useMemo(
    () =>
      x && y
        ? metricChartData(
            runs.map((run) => ({ ...run, parameters: run.parameters ?? {} })),
            { x, y, ...(by ? { by } : {}) },
            (id) => results.byRun.get(id),
          )
        : null,
    [runs, x, y, by, results.byRun],
  );
  const chartData = useMemo(() => ({ points: data?.rows ?? [] }), [data]);

  if (!attrs.experiment || !x || !y) {
    return (
      <FailureMessage
        title="Could not display the metric chart"
        explanation="Needs experiment=, x= and y= attributes."
      />
    );
  }
  if (!found) {
    return (
      <FailureMessage
        title="Could not display the metric chart"
        explanation={`${attrs.experiment} does not resolve.`}
      />
    );
  }
  if (!data || data.withValue === 0) {
    return results.loading ? (
      <ComponentLoading name={NAME} />
    ) : (
      <ComponentNotice name={NAME}>No values for {y} yet.</ComponentNotice>
    );
  }
  const openRun = (key: string): void => {
    const run = runs.find((item) => item.id === key);
    if (run) preview.preview(runPreviewTarget(run));
  };
  const runCount = data.rows.length;
  return (
    <ComponentFrame label={`${y} across ${x}`}>
      <Header
        title={`${y} across ${x}`}
        aside={`${runCount} ${runCount === 1 ? "run" : "runs"} · live`}
      />
      <div className={layoutStyles.content}>
        <OverviewChart
          label={`${y} of every run across ${x}${by ? `, one line per ${by}` : ""}`}
          spec={(palette) => metricSpec(palette, data.axis)}
          specKey={`metric:${data.axis.labels.join(",")}:${data.axis.log}:${data.axis.domain.join(",")}`}
          data={chartData}
          height={SWEEP_HEIGHT + 24}
          onPick={openRun}
        />
      </div>
      {caption ? <p className={layoutStyles.metricChartCaption}>{caption}</p> : null}
    </ComponentFrame>
  );
};

export const metricChartSpec: DocComponentSpec = {
  name: NAME,
  label: "Metric chart",
  description: "A metric across a swept parameter, one line per series; points preview their run",
  keywords: ["chart", "metric", "plot", "sweep", "vega", "result"],
  icon: DataLineRegular,
  template: { experiment: "molab:experiment/", x: "", y: "" },
  Component: MetricChart,
};
