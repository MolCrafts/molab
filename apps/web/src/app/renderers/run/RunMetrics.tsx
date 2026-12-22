import { ui } from "@/lib/ui-tokens";
/**
 * Run Metrics: every chart of the page's attempt, read in the browser by the
 * contributed metric readers (the query the Overview shares) and re-read while
 * the attempt is live. One panel per quantity, its splits overlaid — train on
 * its ± sd band, eval as dots with error bars — and the run's own figures.
 * The header offers the x axis (Step, Time) and the RMSE axis (Log, Linear).
 * No tables: a panel's title carries quantity and unit, its legend sits
 * inside the plot.
 */

import { Button, makeStyles, ToggleButton, tokens } from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import {
  MetricGrid,
  MetricPanel,
  MetricsTemplate,
} from "@/app/components/entity/templates/MetricsTemplate";
import { runFilesQueryOptions } from "@/app/state/entityQueries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { flattenFileNodes } from "@/lib/file-type-discovery";
import {
  curvePanels,
  figureSeries,
  fileColors,
  fileLabels,
  splitPanels,
  writtenKeys,
} from "@/plugins/molplot/figure-model";
import { FigurePanel, panelTitleOf, SeriesChart } from "@/plugins/molplot/MolplotPanels";
import { isFigureFile } from "@/plugins/molplot/molplot-files";
import { DEFAULT_STYLE, type MolplotStyle, wantsLog } from "@/plugins/molplot/panel-data";
import { PALETTE } from "@/plugins/molplot/scalar-series";
import { useAttemptMetrics } from "./useAttemptMetrics";
import { AttemptViewHost } from "./useRunViews";

const useStyles = makeStyles({
  control: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  segmented: { display: "inline-flex", gap: tokens.spacingHorizontalXXS },
  note: { margin: 0, color: tokens.colorNeutralForeground2 },
  empty: { display: "grid", gap: tokens.spacingVerticalS, maxWidth: ui.measure.wide },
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
          <ToggleButton
            appearance="subtle"
            key={choice.value}
            size="small"
            checked={choice.value === value}
            disabled={choice.disabled}
            onClick={() => onChange(choice.value)}
          >
            {choice.label}
          </ToggleButton>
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
    return curvePanels(
      splitPanels(shown, fileColors(paths), fileLabels(paths), writtenKeys(read?.sources ?? [])),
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
      <MetricsTemplate>
        <p className={styles.note}>No attempt yet: a run reports metrics once it runs.</p>
      </MetricsTemplate>
    );
  if (metrics.isPending)
    return (
      <MetricsTemplate>
        <p className={styles.note} role="status">
          Reading the attempt's metric files…
        </p>
      </MetricsTemplate>
    );
  if (panels.length === 0 && figures.length === 0)
    return (
      <MetricsTemplate>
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
      </MetricsTemplate>
    );

  return (
    <MetricsTemplate
      toolbar={
        <>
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
        </>
      }
    >
      {failures.length > 0 ? (
        <p className={styles.note}>
          {failures
            .map((source) => `${source.path} could not be read: ${source.error}`)
            .join(" · ")}
        </p>
      ) : null}
      <MetricGrid>
        {panels.map((panel) => {
          const title = panelTitleOf(panel);
          return (
            <MetricPanel key={panel.id} title={title}>
              <SeriesChart panel={panel} style={style} />
            </MetricPanel>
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
                <FigurePanel key={file.relPath} path={file.relPath} color={PALETTE[0]} />
              ))
            }
          </AttemptViewHost>
        ) : null}
      </MetricGrid>
    </MetricsTemplate>
  );
};
