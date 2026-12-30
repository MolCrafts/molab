/**
 * Run · Metrics: every chart of the page's attempt, in a group per task, the
 * latest task first. A resumed attempt shows the tasks it reused from the
 * attempt that ran them. The files are read in the browser by the contributed
 * metric readers and re-read while the attempt is live.
 */

import {
  Button,
  Label,
  makeStyles,
  Slider,
  ToggleButton,
  tokens,
  useId,
} from "@fluentui/react-components";
import { DataLineRegular, ImageRegular } from "@fluentui/react-icons";
import { useQueries, useQuery } from "@tanstack/react-query";
import { type JSX, useContext, useMemo, useState } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import {
  BarGroup,
  Muted,
  View,
  ViewBar,
  ViewScroll,
  ViewSection,
} from "@/app/components/entity/view";
import { ChartSettings, FindMetrics } from "@/app/renderers/metrics/MetricBar";
import { type MetricSection, MetricSections } from "@/app/renderers/metrics/MetricSections";
import {
  type AttemptLines,
  lineColors,
  linesOfRead,
  runGroups,
} from "@/app/renderers/metrics/metricGroups";
import { usePinnedMetrics } from "@/app/renderers/metrics/usePinnedMetrics";
import { lineageOf, taskRows } from "@/app/renderers/run/runTasks";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "@/app/state/attemptMetricsQuery";
import { runFilesQueryOptions } from "@/app/state/entityQueries";
import { seriesOfRead } from "@/app/state/useAttemptSeries";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { AttemptControl } from "@/components/run/RunOutputView";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { dataColorFor } from "@/lib/chart-tokens";
import { flattenFileNodes } from "@/lib/file-type-discovery";
import { useUiTheme } from "@/lib/ui-theme";
import { ui } from "@/lib/ui-tokens";
import { ChartLegend } from "@/plugins/molplot/ChartLegend";
import { fileLabels } from "@/plugins/molplot/figure-model";
import { FigurePanel } from "@/plugins/molplot/MolplotPanels";
import { LineFields, YAxisField } from "@/plugins/molplot/MolplotStyle";
import { isFigureFile } from "@/plugins/molplot/molplot-files";
import { DEFAULT_STYLE, type MolplotStyle } from "@/plugins/molplot/panel-data";
import type { MetricsRead } from "@/plugins/molplot/read-metrics";
import { PALETTE } from "@/plugins/molplot/scalar-series";
import { useAttemptJournals } from "./useAttemptJournals";
import { AttemptViewHost } from "./useRunViews";

const useStyles = makeStyles({
  smoothing: { display: "flex", alignItems: "center" },
  slider: { width: ui.column.label, minWidth: 0 },
  actions: { display: "flex", columnGap: tokens.spacingHorizontalS },
});

export interface RunMetricsProps {
  /** Why this user may not write; null when they may. */
  writeDeniedReason: string | null;
  run: RunSummary;
  /** The attempt the page shows; null when the run has none. */
  attempt: ExecutionRecordSummary | null;
  onAddReader: () => void;
  onOpenFiles: () => void;
}

/** One attempt's sources as lines, each under its file's name. */
const attemptLines = (executionId: string, read: MetricsRead): AttemptLines => {
  const labels = fileLabels(read.sources.map((source) => source.path));
  return {
    executionId,
    series: read.sources.flatMap((source) =>
      linesOfRead(
        labels.get(source.path) ?? source.path,
        seriesOfRead({ sources: [source], records: source.records }),
      ),
    ),
  };
};

/** The attempt, then the ones it continued: a rerun starts over, so nothing before it counts. */
const resumedFrom = (
  run: RunSummary,
  attempt: ExecutionRecordSummary | null,
): ExecutionRecordSummary[] => {
  const line = lineageOf(run.executionHistory, attempt?.executionId);
  const start = line.findIndex((item) => item.mode !== "resume");
  return start === -1 ? line : line.slice(0, start + 1);
};

const combineReads = (
  queries: readonly { data?: MetricsRead; isPending: boolean; error: Error | null }[],
) => ({
  reads: queries.map((query) => query.data),
  pending: queries[0]?.isPending ?? false,
  error: queries[0]?.error?.message ?? null,
});

/** What each of those attempts recorded, the page's attempt first. */
const useLineage = (run: RunSummary, attempt: ExecutionRecordSummary | null) => {
  const readerIds = useMetricReaderIds();
  const line = useMemo(() => resumedFrom(run, attempt), [run, attempt]);
  const { reads, pending, error } = useQueries({
    queries: line.map((item) =>
      attemptMetricsQueryOptions(
        {
          projectId: run.projectId,
          experimentId: run.experimentId,
          runId: run.id,
          executionId: item.executionId,
        },
        readerIds,
        item.status,
      ),
    ),
    combine: combineReads,
  });
  const lines = useMemo(
    () =>
      line.flatMap((item, index) => {
        const read = reads[index];
        return read ? [attemptLines(item.executionId, read)] : [];
      }),
    [line, reads],
  );
  return { lines, pending, error, sources: reads[0]?.sources ?? [] };
};

const Nothing = ({
  problem,
  onAddReader,
  onOpenFiles,
}: {
  problem: string | null;
  onAddReader: () => void;
  onOpenFiles: () => void;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <ViewSection title="No metrics for this run">
      <EmptyState
        density="inline"
        title={
          problem ??
          "Record them with ctx.metrics.scalar(…) in the workflow, or add a reader for the files the run wrote."
        }
        action={
          <div className={styles.actions}>
            <Button size="small" onClick={onAddReader}>
              Add a reader…
            </Button>
            <Button size="small" onClick={onOpenFiles}>
              Open Files
            </Button>
          </div>
        }
      />
    </ViewSection>
  );
};

export const RunMetrics = ({
  writeDeniedReason,
  run,
  attempt,
  onAddReader,
  onOpenFiles,
}: RunMetricsProps): JSX.Element => {
  const styles = useStyles();
  const mode = useUiTheme();
  const smoothingId = useId("smoothing");
  const attemptPick = useContext(AttemptControl);
  const { lines, pending, error, sources } = useLineage(run, attempt);
  const listing = useQuery({
    ...runFilesQueryOptions(run.projectId, run.experimentId, run.id, attempt?.executionId ?? ""),
    enabled: attempt !== null,
  });
  const { graphs } = useAttemptJournals(run, attempt);
  const pins = usePinnedMetrics(run.projectId, writeDeniedReason);
  const [style, setStyle] = useState<MolplotStyle>(DEFAULT_STYLE);
  const [find, setFind] = useState("");
  const patch = (change: Partial<MolplotStyle>): void =>
    setStyle((current) => ({ ...current, ...change }));

  const groups = useMemo((): MetricSection[] => {
    const rows = attempt ? taskRows(attempt.executionId, graphs, new Map(), Date.now()) : [];
    return runGroups(lines).map(({ from, ...group }) => {
      const task = rows.find((row) => row.id === group.id || row.label === group.id);
      const source = from ?? task?.from;
      return {
        ...group,
        icon: task ? <StatusIcon status={task.status} /> : <DataLineRegular />,
        ...(source ? { note: `reused from ${source}` } : {}),
      };
    });
  }, [lines, attempt, graphs]);
  const timed = lines.some((item) => item.series.some((series) => series.timed));
  const drawn: MolplotStyle = { ...style, x: timed ? style.x : "step" };
  const key = useMemo(
    () =>
      [...lineColors(lines.flatMap((item) => item.series))].map(([label, color]) => ({
        id: label,
        label,
        color: dataColorFor(color, mode),
      })),
    [lines, mode],
  );
  const figures = useMemo(
    () => (listing.data ? flattenFileNodes(listing.data.nodes).filter(isFigureFile) : []),
    [listing.data],
  );

  if (attempt === null)
    return (
      <Nothing
        problem="No attempts yet: a run reports metrics once it runs."
        onAddReader={onAddReader}
        onOpenFiles={onOpenFiles}
      />
    );
  if (pending)
    return <WorkbenchOperationState kind="loading" title="Reading metrics…" density="compact" />;
  const unread = sources
    .filter((source) => source.error)
    .map((source) => `${source.path} could not be read: ${source.error}`);
  const problem = [error, ...unread, pins.error].filter(Boolean).join(" · ");
  if (groups.length === 0 && figures.length === 0)
    return (
      <Nothing problem={problem || null} onAddReader={onAddReader} onOpenFiles={onOpenFiles} />
    );

  return (
    <View>
      <ViewBar
        label="Metrics view"
        end={
          <>
            <BarGroup>
              {(["step", "time"] as const).map((x) => (
                <ToggleButton
                  key={x}
                  size="small"
                  appearance="subtle"
                  checked={drawn.x === x}
                  disabled={x === "time" && !timed}
                  onClick={() => patch({ x })}
                >
                  {x === "step" ? "Step" : "Time"}
                </ToggleButton>
              ))}
            </BarGroup>
            <div className={styles.smoothing}>
              <Label id={smoothingId} size="small">
                Smoothing
              </Label>
              <Slider
                size="small"
                aria-labelledby={smoothingId}
                className={styles.slider}
                min={0}
                max={0.99}
                input={{ step: 0.01 }}
                value={style.smoothing}
                onChange={(_, { value }) => patch({ smoothing: value })}
              />
            </div>
            <ChartSettings>
              <LineFields style={style} onChange={patch} />
              <YAxisField style={style} onChange={patch} />
            </ChartSettings>
          </>
        }
      >
        {run.executionHistory.length > 1 ? attemptPick : null}
        <FindMetrics value={find} onChange={setFind} />
        <ChartLegend placement="inline" minEntries={1} series={key} />
        {problem ? <Muted title={problem}>{problem}</Muted> : null}
      </ViewBar>
      <ViewScroll>
        <MetricSections
          latest
          groups={groups}
          find={find}
          style={drawn}
          pins={pins}
          figures={{
            icon: <ImageRegular />,
            count: figures.length,
            // A figure reads its file through the run view host, as on Files.
            content: (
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
                      color={PALETTE[0] as string}
                    />
                  ))
                }
              </AttemptViewHost>
            ),
          }}
        />
      </ViewScroll>
    </View>
  );
};
