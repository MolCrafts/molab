/**
 * One metric, drawn across the selected runs.
 *
 * The matrix answers "what differs"; this answers "by how much, and how did it
 * get there" for the one row the user pointed at. Which chart depends on what
 * the runs actually recorded, not on a preference:
 *
 * - every run logged a single value → **bars**, one per run. A line through
 *   one point per series says nothing the number did not already say.
 * - some run logged a series → **lines**, overlaid, with the aggregation and
 *   grouping controls that only make sense once there is a curve.
 *
 * The frame is the one the single-run metrics view already uses: a Display
 * sidebar that folds away to a rail, and the chart taking every pixel that is
 * left. Two ways to look at a curve, laid out two different ways, is a tax on
 * whoever moves between them — and here the chart is the whole point of the
 * dialog, so prose around it is prose in the way. What the reader still has to
 * be told (a step counter that restarts, steps dropped in alignment, an
 * aggregation that could not run) is a warning icon in the title bar, not a
 * paragraph under the plot.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogSurface,
  DialogTitle,
  makeStyles,
  Select,
  Slider,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ArrowResetRegular, DismissRegular, WarningRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/app/components/entity";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";

import {
  type AggregateOp,
  ChartLegend,
  ChartWorkbench,
  MolplotBarChart,
  MolplotLineChart,
  type MolplotLineChartHandle,
  pickKeySeries,
  type RunAllSeries,
  selectAggregateConfig,
  stepResets,
} from "@/plugins/molplot";

import {
  aggregateFeasibility,
  type XMode,
  type YNormalize,
  type YScale,
} from "@/plugins/molplot/aggregateSeries";
import { PALETTE } from "@/plugins/molplot/scalar-series";

import {
  type ColorBy,
  colorByFromValue,
  colorByToValue,
  groupableParameters,
  groupLabels,
} from "./grouping";
import { shortestUniqueLabels } from "./labels";
import type { CompareEntry } from "./types";

const useLayoutStyles = makeStyles({
  chart: { width: "100%", height: "100%" },
  column: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  caption: {
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  select: {
    width: "100%",
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  smoothingSlider: {
    flex: "1",
  },
  identifier: {
    width: "2rem",
    textAlign: "right",
    fontFamily: tokens.fontFamilyMonospace,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  dialogSurface: {
    display: "flex",
    height: "90vh",
    width: "85vw",
    maxWidth: "none",
    flexDirection: "column",
    gap: "0",
    overflow: "hidden",
    padding: "0",
    "@media (width >= 40rem)": {
      maxWidth: "none",
    },
  },
  body: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 },
  header: {
    display: "flex",
    height: "2.5rem",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
  },
  dialogTitle: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightMedium,
  },
  metricDetailDialogRow: {
    display: "flex",
    width: "1.75rem",
    height: "1.75rem",
    alignItems: "center",
    justifyContent: "center",
    color: tokens.colorStatusWarningForeground1,
  },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
  },
  overlay: {
    position: "absolute",
    width: "1px",
    height: "1px",
    padding: "0",
    margin: "-1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    ...shorthands.borderWidth("0"),
  },
  metricDetailDialogIcon: {
    width: "14px",
    height: "14px",
  },
  chartWorkbench: {
    minHeight: "0",
    flex: "1",
  },
  emptyFrame: workbenchLayout.panelInset,
  scrollArea: {
    position: "relative",
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
  },
});

export interface MetricDetailDialogProps {
  metricKey: string | null;
  entries: CompareEntry[];
  perRunAll: RunAllSeries[];
  onClose: () => void;
}

interface ViewSettings {
  op: AggregateOp;
  colorBy: ColorBy;
  xMode: XMode;
  yScale: YScale;
  normalize: YNormalize;
  smoothing: number;
}

const DEFAULT_VIEW: ViewSettings = {
  op: "overlay",
  colorBy: { kind: "run" },
  xMode: "step",
  yScale: "linear",
  normalize: "none",
  smoothing: 0,
};

const Field = ({ label, children }: { label: string; children: JSX.Element }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.column}>
      <span className={layoutStyles.caption}>{label}</span>
      {children}
    </div>
  );
};

export const MetricDetailDialog = ({
  metricKey,
  entries,
  perRunAll,
  onClose,
}: MetricDetailDialogProps): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const [view, setView] = useState<ViewSettings>(DEFAULT_VIEW);
  const chartRef = useRef<MolplotLineChartHandle | null>(null);
  const { op, colorBy, xMode, yScale, normalize, smoothing } = view;
  const patch = (next: Partial<ViewSettings>): void =>
    setView((current) => ({ ...current, ...next }));

  const names = useMemo(() => shortestUniqueLabels(entries), [entries]);
  const groups = useMemo(() => groupLabels(entries, colorBy), [entries, colorBy]);
  const parameters = useMemo(() => groupableParameters(entries), [entries]);

  const grouped = useMemo(
    () => perRunAll.map((row) => ({ ...row, label: groups.get(row.key) ?? row.label })),
    [perRunAll, groups],
  );

  const picked = useMemo(
    () => (metricKey ? pickKeySeries(grouped, metricKey) : []),
    [grouped, metricKey],
  );

  // The data decides the chart: one point everywhere means there is no curve.
  const isScalarOnly = picked.length > 0 && picked.every((r) => r.series.points.length === 1);

  // A step axis that goes backwards is a solver restarting its counter, not a
  // broken file — say so, because a curve that doubles back looks like damage.
  const resetRuns = useMemo(() => picked.filter((r) => stepResets(r.series) > 0).length, [picked]);

  const feasibility = useMemo(
    () => (picked.length > 0 ? aggregateFeasibility(picked.map((r) => r.series)) : null),
    [picked],
  );

  const line = useMemo(() => {
    if (isScalarOnly || picked.length === 0 || !metricKey) return null;
    return selectAggregateConfig(op, picked, {
      xMode,
      yScale,
      smoothing,
      normalize,
      metricKey,
    });
  }, [isScalarOnly, picked, op, xMode, yScale, smoothing, normalize, metricKey]);

  // Bars are grouped the same way lines are: one colour per group, one bar per
  // run, so switching "colour by" reads the same in both charts.
  const bars = useMemo(() => {
    if (!isScalarOnly || !metricKey) return null;
    const order: string[] = [];
    for (const row of picked) {
      if (!order.includes(row.label)) order.push(row.label);
    }
    return {
      series: order.map((label) => ({
        id: label,
        label,
        color: PALETTE[order.indexOf(label) % PALETTE.length],
        points: picked
          .filter((row) => row.label === label)
          .map((row) => ({
            x: names.get(row.key) ?? row.key,
            y: row.series.points[0].y,
          })),
      })),
      orientation: "h" as const,
      xAxis: { label: metricKey },
      // The legend is drawn in HTML beneath the plot, so a run name that
      // does not fit the canvas is still readable on hover.
      showLegend: false,
      theme: "auto" as const,
    };
  }, [isScalarOnly, picked, metricKey, names]);

  const lineConfig = useMemo(() => (line ? { ...line.config, showLegend: false } : null), [line]);

  const warnings = useMemo(() => {
    const out: string[] = [];
    if (!isScalarOnly && resetRuns > 0 && xMode === "step") {
      out.push(
        `${resetRuns} run${resetRuns === 1 ? "" : "s"} restart the step counter (a minimisation block, or reset_timestep), so the curve doubles back — switch the X axis to wall time.`,
      );
    }
    if (line && line.dropped > 0) out.push(`${line.dropped} unaligned steps dropped.`);
    if (line?.blockedReason) out.push(`Showing overlay — ${line.blockedReason}`);
    return out;
  }, [isScalarOnly, line, resetRuns, xMode]);

  if (!metricKey) return null;

  const perStepBlocked = feasibility?.ok === false;

  /** Back to the view the dialog opened with — settings and pan/zoom alike. */
  const reset = (): void => {
    setView(DEFAULT_VIEW);
    void chartRef.current?.resetZoom();
  };

  const controls = (
    <>
      <Field label="Color by">
        <Select
          appearance="underline"
          value={colorByToValue(colorBy)}
          className={layoutStyles.select}
          onChange={(_, { value }) => patch({ colorBy: colorByFromValue(value) })}
        >
          <option value="run">Run</option>
          <option value="experiment">Experiment</option>
          <option value="project">Project</option>
          <option value="workspace">Workspace</option>
          {parameters.map((name) => (
            <option key={name} value={`param:${name}`}>
              Parameter · {name}
            </option>
          ))}
        </Select>
      </Field>

      {/* Aggregation, axes and smoothing only mean anything for a curve. */}
      {!isScalarOnly && (
        <>
          <Field label="Combine">
            <Select
              appearance="underline"
              value={op}
              className={layoutStyles.select}
              onChange={(_, { value }) => patch({ op: value as AggregateOp })}
            >
              <option value="overlay">Overlay</option>
              <option value="mean" disabled={perStepBlocked}>
                Mean
              </option>
              <option value="errorbar" disabled={perStepBlocked}>
                Errorbar (±std)
              </option>
            </Select>
          </Field>
          <Field label="X axis">
            <Select
              appearance="underline"
              value={xMode}
              className={layoutStyles.select}
              onChange={(_, { value }) => patch({ xMode: value as XMode })}
            >
              <option value="step">Step</option>
              <option value="wall">Wall time</option>
              <option value="progress">Progress (0-1)</option>
            </Select>
          </Field>
          <Field label="Y axis">
            <Select
              appearance="underline"
              value={yScale}
              className={layoutStyles.select}
              onChange={(_, { value }) => patch({ yScale: value as YScale })}
            >
              <option value="linear">Linear</option>
              <option value="log">Log</option>
            </Select>
          </Field>
          <Field label="Rescale">
            <Select
              appearance="underline"
              value={normalize}
              className={layoutStyles.select}
              onChange={(_, { value }) => patch({ normalize: value as YNormalize })}
            >
              <option value="none">None</option>
              <option value="first">Relative to first</option>
              <option value="minmax">Normalised 0-1</option>
            </Select>
          </Field>
          <Field label="Smoothing">
            <div className={layoutStyles.row}>
              <Slider
                min={0}
                max={0.99}
                input={{ step: 0.01 }}
                className={layoutStyles.smoothingSlider}
                aria-label="EMA smoothing weight"
                value={smoothing}
                onChange={(_, { value }) => patch({ smoothing: value })}
              />
              <span className={layoutStyles.identifier}>{smoothing.toFixed(2)}</span>
            </div>
          </Field>
        </>
      )}
    </>
  );

  return (
    <Dialog open onOpenChange={(_, { open: next }) => !next && onClose()}>
      <DialogSurface className={layoutStyles.dialogSurface}>
        <DialogBody className={layoutStyles.body}>
          <header className={layoutStyles.header}>
            <DialogTitle className={layoutStyles.dialogTitle}>{metricKey}</DialogTitle>
            {/* A status, not an action — so it is a marked-up icon with its text
              in `title` and for screen readers, rather than a button that
              does nothing when pressed. */}
            {warnings.length > 0 && (
              <span title={warnings.join(" ")} className={layoutStyles.metricDetailDialogRow}>
                <WarningRegular className={layoutStyles.icon} aria-hidden />
                <span className={layoutStyles.overlay}>{warnings.join(" ")}</span>
              </span>
            )}
            <Tooltip content="Reset the view" relationship="label">
              <Button
                onClick={reset}
                appearance="subtle"
                size="small"
                aria-label="Reset the view"
                icon={<ArrowResetRegular className={layoutStyles.metricDetailDialogIcon} />}
              />
            </Tooltip>
            <Tooltip content="Close" relationship="label">
              <Button
                onClick={onClose}
                appearance="subtle"
                size="small"
                aria-label="Close"
                icon={<DismissRegular className={layoutStyles.metricDetailDialogIcon} />}
              />
            </Tooltip>
          </header>

          <ChartWorkbench
            key={metricKey}
            settings={controls}
            defaultOpen={!isScalarOnly}
            className={layoutStyles.chartWorkbench}
          >
            {picked.length === 0 ? (
              <div className={layoutStyles.emptyFrame}>
                <EmptyState density="compact" title="Not recorded" />
              </div>
            ) : (
              <div className={layoutStyles.scrollArea}>
                {bars ? (
                  <MolplotBarChart config={bars} className={layoutStyles.chart} />
                ) : lineConfig ? (
                  <MolplotLineChart
                    ref={chartRef}
                    config={lineConfig}
                    className={layoutStyles.chart}
                  />
                ) : null}
                <ChartLegend
                  placement="overlay"
                  series={bars?.series ?? lineConfig?.series ?? []}
                />
              </div>
            )}
          </ChartWorkbench>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
