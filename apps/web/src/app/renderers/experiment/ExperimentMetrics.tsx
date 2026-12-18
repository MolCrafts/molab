/**
 * Experiment · Metrics: one chart per metric, one line per run, coloured by a
 * parameter (system by default), the legend inside the plot at the top right.
 * Several kinds of run log different metrics, so the view starts narrowed to
 * the commonest kind ("kind = train-monitor · 7 runs"). Curves fill their own
 * plot; "Shared x" (off by default) gives every chart one x range.
 *
 * Compare is a mode of this tab (owner decision 3): with `?compare=` it shows
 * only those runs, under "Comparing 3 runs" with a removable chip per run, the
 * parameters that differ, and each evaluation's ± sd. Dismiss returns to the
 * plain view.
 */

import {
  Button,
  Dropdown,
  Label,
  Menu,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Option,
  Switch,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ChevronDownRegular, DismissRegular } from "@fluentui/react-icons";
import { type JSX, useId, useMemo, useState } from "react";
import { EmptyState } from "@/app/components/entity";
import { OverviewChart } from "@/app/components/entity/gauges/vega/OverviewChart";
import { useExperimentLayout } from "@/app/renderers/experiment/experimentLayout";
import {
  colorGroups,
  compareLabel,
  comparePrefix,
  defaultColorBy,
  defaultKind,
  type MetricPanel,
  metricPanels,
  panelAxes,
  parameterDiff,
  parameterDiffSentence,
  spreadAcrossGroups,
  varyingKeys,
} from "@/app/renderers/experiment/experimentMetricsModel";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { MAX_SERIES_RUNS, useRunSeries } from "@/app/renderers/experiment/useRunSeries";
import type { RunSummary } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { useUiTheme } from "@/lib/ui-theme";
import { ChartLegend } from "@/plugins/molplot/ChartLegend";
import { panelTitleOf } from "@/plugins/molplot/MolplotPanels";
import {
  axisLabelExpr,
  DEFAULT_STYLE,
  logAxis,
  type MolplotStyle,
  panelChartRows,
} from "@/plugins/molplot/panel-data";
import { seriesSpec } from "@/plugins/molplot/panel-spec";

const CHART_HEIGHT = 220;
/** Measurements as measured: no smoothing, no raw trace behind. */
const STYLE: MolplotStyle = { ...DEFAULT_STYLE, smoothing: 0, raw: false };

const useStyles = makeStyles({
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    minHeight: "32px",
  },
  colorBy: { minWidth: "88px" },
  chip: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    height: "24px",
    paddingInlineStart: tokens.spacingHorizontalS,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke1),
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    whiteSpace: "nowrap",
  },
  chipNoDismiss: { paddingInlineEnd: tokens.spacingHorizontalS },
  chipButton: { minWidth: "24px", height: "24px" },
  kindTrigger: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    minWidth: "0",
    height: "22px",
    paddingInline: "0",
  },
  title: {
    margin: "0",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  chips: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalS },
  panelTitle: {
    margin: "0",
    marginBlockEnd: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  plot: { position: "relative" },
  // Across the top of the plot, as Foundations · Charts draws an overlay legend.
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: tokens.spacingHorizontalL,
    maxWidth: "70%",
  },
  charts: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalXXL },
});

const MetricChart = ({
  model,
  xDomain,
}: {
  model: MetricPanel;
  xDomain: readonly [number, number] | undefined;
}): JSX.Element => {
  const styles = useStyles();
  const { panel, legend } = model;
  const rows = useMemo(() => panelChartRows(panel, STYLE), [panel]);
  const data = useMemo(() => ({ rows }), [rows]);
  const log = logAxis(STYLE, panel);
  const options = {
    height: CHART_HEIGHT,
    time: false,
    log,
    yLabels: axisLabelExpr(STYLE),
    raw: false,
    ...panelAxes(rows, log, xDomain),
  };
  const title = panelTitleOf(panel);
  return (
    <section aria-label={title}>
      <h3 className={styles.panelTitle}>{title}</h3>
      <div className={styles.plot}>
        <OverviewChart
          label={`${title} by step`}
          spec={(palette) => seriesSpec(palette, options)}
          specKey={JSON.stringify(options)}
          data={data}
          height={CHART_HEIGHT}
        />
        <ChartLegend series={legend} minEntries={1} className={styles.legend} />
      </div>
    </section>
  );
};

export interface ExperimentMetricsProps {
  /** Every run of the experiment, as the Runs tab lists them. */
  runs: readonly RunSummary[];
  facts: readonly RunFacts[];
  /** The compared run ids (`?compare=`); empty for the plain view. */
  compared: readonly string[];
  onCompareChange: (runIds: readonly string[]) => void;
}

export const ExperimentMetrics = ({
  runs,
  facts,
  compared,
  onCompareChange,
}: ExperimentMetricsProps): JSX.Element => {
  const layout = useExperimentLayout();
  const styles = useStyles();
  const mode = useUiTheme();
  const colorById = useId();
  const comparing = compared.length > 0;

  const firstKind = useMemo(() => defaultKind(facts), [facts]);
  // undefined: the default narrowing; null: every kind.
  const [kindChoice, setKindChoice] = useState<string | null | undefined>(undefined);
  const kind = kindChoice === undefined ? firstKind : kindChoice;
  const kinds = useMemo(
    () => [...new Set(facts.map((fact) => fact.kind).filter((k): k is string => Boolean(k)))],
    [facts],
  );

  const shown = useMemo(() => {
    if (comparing) {
      const byId = new Map(facts.map((fact) => [fact.id, fact]));
      return compared.flatMap((id) => {
        const fact = byId.get(id);
        return fact ? [fact] : [];
      });
    }
    return kind ? facts.filter((fact) => fact.kind === kind) : [...facts];
  }, [comparing, compared, facts, kind]);

  const colorOptions = useMemo(() => [...varyingKeys(shown), "run"], [shown]);
  const [colorChoice, setColorChoice] = useState<string | null>(null);
  const colorBy =
    colorChoice && colorOptions.includes(colorChoice) ? colorChoice : defaultColorBy(shown);
  const [sharedX, setSharedX] = useState(false);

  const runById = useMemo(() => new Map(runs.map((run) => [run.id, run])), [runs]);
  const groups = useMemo(() => colorGroups(shown, colorBy, mode), [shown, colorBy, mode]);
  // Past the read limit, every colour group keeps some of its runs.
  const drawn = useMemo(() => spreadAcrossGroups(groups, MAX_SERIES_RUNS), [groups]);
  const sources = useMemo(() => {
    const factOf = new Map(shown.map((fact) => [fact.id, fact]));
    return drawn.flatMap((id) => {
      const run = runById.get(id);
      const fact = factOf.get(id);
      return run && fact ? [{ run, label: fact.label, color: "" }] : [];
    });
  }, [drawn, shown, runById]);
  const series = useRunSeries(sources, true);

  const panels = useMemo(
    () => metricPanels(series.runs, shown, groups, { comparing, colorBy, mode }),
    [series.runs, shown, groups, comparing, colorBy, mode],
  );
  const xDomain = useMemo((): readonly [number, number] | undefined => {
    if (!sharedX) return undefined;
    let last = Number.NEGATIVE_INFINITY;
    for (const { panel } of panels) {
      for (const line of panel.lines)
        last = Math.max(last, line.series.points.at(-1)?.step ?? last);
    }
    return Number.isFinite(last) ? [0, last] : undefined;
  }, [sharedX, panels]);

  const prefix = comparePrefix(shown);
  const diff = comparing ? parameterDiffSentence(parameterDiff(shown, colorBy)) : "";

  const toolbar = (
    <div className={styles.toolbar}>
      <Label htmlFor={colorById} size="small" className={layout.muted}>
        Color by
      </Label>
      <Dropdown
        id={colorById}
        appearance="underline"
        size="small"
        className={styles.colorBy}
        value={colorBy}
        selectedOptions={[colorBy]}
        onOptionSelect={(_, data) => setColorChoice(data.optionValue ?? null)}
      >
        {colorOptions.map((option) => (
          <Option key={option} value={option}>
            {option}
          </Option>
        ))}
      </Dropdown>
      {!comparing && kinds.length > 1 ? (
        <span className={mergeClasses(styles.chip, !kind && styles.chipNoDismiss)}>
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button
                appearance="transparent"
                size="small"
                className={styles.kindTrigger}
                icon={kind ? undefined : <ChevronDownRegular />}
                iconPosition="after"
              >
                {kind ? `kind = ${kind}` : "kind: all"}
              </Button>
            </MenuTrigger>
            <MenuPopover>
              <MenuList
                checkedValues={{ kind: [kind ?? ""] }}
                onCheckedValueChange={(_, data) => setKindChoice(data.checkedItems[0] || null)}
              >
                <MenuItemRadio name="kind" value="">
                  All kinds
                </MenuItemRadio>
                {kinds.map((option) => (
                  <MenuItemRadio key={option} name="kind" value={option}>
                    {option}
                  </MenuItemRadio>
                ))}
              </MenuList>
            </MenuPopover>
          </Menu>
          {kind ? (
            <Tooltip content="Show every kind" relationship="label">
              <Button
                appearance="transparent"
                size="small"
                className={styles.chipButton}
                icon={<DismissRegular />}
                onClick={() => setKindChoice(null)}
              />
            </Tooltip>
          ) : null}
        </span>
      ) : null}
      {!comparing ? (
        <span className={mergeClasses(layout.caption, layout.numeric)}>
          {shown.length} {shown.length === 1 ? "run" : "runs"}
        </span>
      ) : null}
      <span className={layout.spacer} />
      <Switch
        label="Shared x"
        labelPosition="before"
        checked={sharedX}
        onChange={(_, data) => setSharedX(data.checked)}
      />
    </div>
  );

  const header = comparing ? (
    <div className={layout.section}>
      <div className={styles.toolbar}>
        <h2 className={styles.title}>
          Comparing {shown.length} {shown.length === 1 ? "run" : "runs"}
        </h2>
        <div className={styles.chips}>
          {shown.map((fact) => {
            const { label, jobId } = compareLabel(fact, prefix);
            return (
              <span key={fact.id} className={styles.chip}>
                <StatusIcon status={fact.status} />
                <span>{label}</span>
                {jobId ? <span className={layout.job}>{jobId}</span> : null}
                <Tooltip
                  content={`Remove ${label}${jobId ? ` ${jobId}` : ""}`}
                  relationship="label"
                >
                  <Button
                    appearance="transparent"
                    size="small"
                    className={styles.chipButton}
                    icon={<DismissRegular />}
                    onClick={() => onCompareChange(compared.filter((id) => id !== fact.id))}
                  />
                </Tooltip>
              </span>
            );
          })}
        </div>
        <span className={layout.spacer} />
        <Button icon={<DismissRegular />} size="small" onClick={() => onCompareChange([])}>
          Dismiss
        </Button>
      </div>
      <span className={layout.caption}>{diff}</span>
    </div>
  ) : null;

  const body =
    shown.length === 0 ? (
      <EmptyState
        title={comparing ? "None of these runs is in this experiment" : "No runs"}
        density="compact"
      />
    ) : panels.length === 0 && series.pending > 0 ? (
      <WorkbenchOperationState
        kind="loading"
        density="compact"
        title="Reading metrics…"
        skeletonRows={3}
      />
    ) : panels.length === 0 ? (
      <EmptyState
        title={
          comparing
            ? "These runs recorded no metrics"
            : `No metrics for ${kind ? `${kind} runs` : "these runs"}`
        }
        density="compact"
      />
    ) : (
      <div className={styles.charts}>
        {panels.map((model) => (
          <MetricChart key={model.panel.id} model={model} xDomain={xDomain} />
        ))}
      </div>
    );

  return (
    <div className={layout.page}>
      <div className={layout.stack}>
        {header}
        {toolbar}
        {/* Above the charts: what is not drawn must be said before what is. */}
        {shown.length > drawn.length ? (
          <span className={layout.caption}>
            {drawn.length} of {shown.length} runs drawn
            {colorBy === "run" ? "" : `, some of every ${colorBy}`}; filter by a parameter to see
            the rest.
          </span>
        ) : null}
        {series.failed + series.unreadable > 0 ? (
          <span className={layout.caption}>
            {series.failed + series.unreadable}{" "}
            {series.failed + series.unreadable === 1 ? "run's" : "runs'"} metrics could not be read
            in full; the run's Metrics tab says why.
          </span>
        ) : null}
        {body}
      </div>
    </div>
  );
};
