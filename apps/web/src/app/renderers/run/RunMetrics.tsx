/**
 * Run Metrics: every chart of the page's attempt, read in the browser by the
 * contributed metric readers (the query the Overview shares) and re-read while
 * the attempt is live. One panel per quantity, its splits overlaid — train on
 * its ± sd band, eval as dots with error bars — and the run's own figures.
 * The header offers the x axis (Step, Time) and the RMSE axis (Log, Linear).
 * No tables: a panel's title carries quantity and unit, its legend sits
 * inside the plot.
 */

import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { runFilesQueryOptions } from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { flattenFileNodes } from "@/lib/file-type-discovery";
import { formatMetricName, formatQuantity } from "@/lib/format";
import {
  figureSeries,
  fileColors,
  fileLabels,
  splitPanels,
  writtenKeys,
} from "@/plugins/molplot/figure-model";
import { FigurePanel, SeriesChart } from "@/plugins/molplot/MolplotPanels";
import { isFigureFile } from "@/plugins/molplot/molplot-files";
import { DEFAULT_STYLE, type MolplotStyle, wantsLog } from "@/plugins/molplot/panel-data";
import { PANEL_HEIGHT } from "@/plugins/molplot/panel-spec";
import { PALETTE } from "@/plugins/molplot/scalar-series";
import { useAttemptMetrics } from "./useAttemptMetrics";
import { AttemptViewHost } from "./useRunViews";

const useStyles = makeStyles({
  root: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalL,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXL,
    minWidth: 0,
    boxSizing: "border-box",
  },
  header: {
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalXL,
  },
  control: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  segmented: {
    display: "inline-flex",
    margin: 0,
    padding: 0,
    border: "none",
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
  },
  segment: {
    minWidth: "48px",
    fontWeight: tokens.fontWeightRegular,
    ":not(:first-child)": { borderTopLeftRadius: 0, borderBottomLeftRadius: 0, marginLeft: "-1px" },
    ":not(:last-child)": { borderTopRightRadius: 0, borderBottomRightRadius: 0 },
  },
  pressed: {
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    ":hover": {
      backgroundColor: tokens.colorBrandBackground2Hover,
      color: tokens.colorBrandForeground1,
    },
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 420px), 1fr))",
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalXL,
  },
  panel: { display: "grid", gap: tokens.spacingVerticalS, minWidth: 0 },
  title: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  note: { margin: 0, color: tokens.colorNeutralForeground2 },
  empty: { display: "grid", gap: tokens.spacingVerticalS, maxWidth: "640px" },
  emptyTitle: {
    margin: 0,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  emptyActions: { display: "flex", gap: tokens.spacingHorizontalS },
  code: { fontFamily: tokens.fontFamilyMonospace },
});

/** Two or three mutually exclusive choices, the chosen one washed in the brand tint. */
export const Segmented = <Value extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: Value;
  choices: readonly { value: Value; label: string; disabled?: boolean }[];
  onChange: (next: Value) => void;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <span className={styles.control}>
      <span aria-hidden>{label}</span>
      <fieldset aria-label={label} className={styles.segmented}>
        {choices.map((choice) => (
          <Button
            key={choice.value}
            size="small"
            aria-pressed={choice.value === value}
            disabled={choice.disabled}
            className={mergeClasses(styles.segment, choice.value === value && styles.pressed)}
            onClick={() => onChange(choice.value)}
          >
            {choice.label}
          </Button>
        ))}
      </fieldset>
    </span>
  );
};

export interface RunMetricsProps {
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  onAddReader: () => void;
  onOpenFiles: () => void;
}

const PLAIN: MolplotStyle = { ...DEFAULT_STYLE, smoothing: 0, raw: false };

export const RunMetrics = ({
  run,
  attempt,
  onAddReader,
  onOpenFiles,
}: RunMetricsProps): JSX.Element => {
  const styles = useStyles();
  const metrics = useAttemptMetrics(run, attempt);
  const listing = useQuery({
    ...runFilesQueryOptions(run.projectId, run.experimentId, run.id, attempt?.executionId ?? ""),
    enabled: attempt !== null,
  });
  const [x, setX] = useState<"step" | "time">("step");
  const [y, setY] = useState<"auto" | "linear">("auto");
  const read = metrics.data;
  const series = useMemo(() => figureSeries(read?.sources ?? [], null), [read]);
  const timed = series.some((item) => item.timed);
  const style: MolplotStyle = { ...PLAIN, x: timed ? x : "step", y };
  const panels = useMemo(() => {
    const paths = (read?.sources ?? []).map((source) => source.path);
    const shown = style.x === "time" ? series.filter((item) => item.timed) : series;
    return splitPanels(
      shown,
      fileColors(paths),
      fileLabels(paths),
      writtenKeys(read?.sources ?? []),
    );
  }, [read, series, style.x]);
  const figures = useMemo(
    () => (listing.data ? flattenFileNodes(listing.data.nodes).filter(isFigureFile) : []),
    [listing.data],
  );
  const logPanels = panels.some((panel) => wantsLog({ ...style, y: "auto" }, panel));
  const failures = (read?.sources ?? []).filter((source) => source.error);

  if (attempt === null)
    return (
      <div className={styles.root}>
        <p className={styles.note}>No attempt yet: a run reports metrics once it runs.</p>
      </div>
    );
  if (metrics.isPending)
    return (
      <div className={styles.root}>
        <p className={styles.note} role="status">
          Reading the attempt's metric files…
        </p>
      </div>
    );
  if (panels.length === 0 && figures.length === 0)
    return (
      <div className={styles.root}>
        <section className={styles.empty} aria-label="No metrics for this run">
          <h2 className={styles.emptyTitle}>No metrics for this run</h2>
          <p className={styles.note}>
            Metrics come from <span className={styles.code}>ctx.metrics.scalar(…)</span> in the
            workflow, or from a reader that matches files the run wrote. This run has neither yet.
          </p>
          {metrics.error || failures.length > 0 ? (
            <p className={styles.note}>
              {metrics.error
                ? `The metric files could not be read: ${metrics.error instanceof Error ? metrics.error.message : String(metrics.error)}`
                : failures.map((source) => `${source.path}: ${source.error}`).join(" · ")}
            </p>
          ) : null}
          <div className={styles.emptyActions}>
            <Button size="small" onClick={onAddReader}>
              Add a reader…
            </Button>
            <Button size="small" onClick={onOpenFiles}>
              Open Files
            </Button>
          </div>
        </section>
      </div>
    );

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <Segmented
          label="x axis"
          value={style.x}
          choices={[
            { value: "step", label: "Step" },
            { value: "time", label: "Time", disabled: !timed },
          ]}
          onChange={setX}
        />
        {logPanels ? (
          <Segmented
            label="RMSE axis"
            value={y}
            choices={[
              { value: "auto", label: "Log" },
              { value: "linear", label: "Linear" },
            ]}
            onChange={setY}
          />
        ) : null}
      </div>
      {failures.length > 0 ? (
        <p className={styles.note}>
          {failures
            .map((source) => `${source.path} could not be read: ${source.error}`)
            .join(" · ")}
        </p>
      ) : null}
      <div className={styles.grid}>
        {panels.map((panel) => {
          const title = formatQuantity(formatMetricName(panel.title), panel.unit);
          return (
            <section key={panel.id} aria-label={title} className={styles.panel}>
              <h2 className={styles.title}>{title}</h2>
              <SeriesChart panel={panel} style={style} height={PANEL_HEIGHT + 40} />
            </section>
          );
        })}
        {figures.length > 0 ? (
          // A figure reads its file through the run view host, as on Files.
          <AttemptViewHost
            run={run}
            attempt={attempt}
            dir={listing.data?.runDir ?? null}
            onOpenFile={onOpenFiles}
          >
            {() =>
              figures.map((file) => (
                <FigurePanel
                  key={file.relPath}
                  path={file.relPath}
                  color={PALETTE[0]}
                  wide={false}
                />
              ))
            }
          </AttemptViewHost>
        ) : null}
      </div>
    </div>
  );
};
