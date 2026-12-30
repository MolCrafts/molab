/**
 * Everything MolPlot's view draws, derived from the attempt's reads and the
 * viewer's choices: the files and their series, the panels and the state.
 *
 * Metric files are one TanStack query per attempt (`runKeys.metrics`): every
 * claimed file read by whichever contributed reader claims it, at the shared
 * resolution (`POINTS_PER_SERIES`, thinned per series by the reader). A table
 * is read as text, by the query the file views share.
 */

import type { AttemptFile, RunAttempt } from "@molcrafts/molab-plugin";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { attemptMetricsQueryOptions, useMetricReaderIds } from "@/app/state/attemptMetricsQuery";
import { metricsRefetchInterval, runFileTextQueryOptions } from "@/app/state/entityQueries";
import type { RunViewStateSpec } from "@/components/run/RunViewState";
import {
  type FigureSeries,
  figureSeries,
  fileColors,
  fileLabels,
  foldSpreads,
  type GroupBy,
  groupPanels,
  type PanelModel,
} from "./figure-model";
import { metricId } from "./metric-address";
import { isFigureFile } from "./molplot-files";
import type { MolplotStyle } from "./panel-data";
import { MAX_READ_BYTES, type MetricsRead } from "./read-metrics";
import { listTasks } from "./scalar-series";
import { isTableFile, tableSeries } from "./table-series";

/** One quantity of a file, or a figure: what a check draws or hides. */
export interface ViewSeries {
  id: string;
  label: string;
}

/** One file of the view's list. */
export interface ViewFile {
  path: string;
  label: string;
  color: string;
  size: number | null;
  figure: boolean;
  /** The reader failed on it; it draws nothing. */
  error: string | null;
}

/** What one file offers to draw. */
export interface FileSeries extends ViewFile {
  series: ViewSeries[];
}

const choiceOf = (item: FigureSeries): string => `${item.file}\u0000${metricId(item.address)}`;

/** Each file with its quantities; a file that gave none is left out unless its read failed. */
export const fileChoices = (
  files: readonly ViewFile[],
  series: readonly FigureSeries[],
): FileSeries[] => {
  const drawn = foldSpreads(series);
  return files
    .map((file) => ({
      ...file,
      series: [
        ...new Map(
          drawn
            .filter((item) => item.file === file.path)
            .map((item) => [choiceOf(item), metricId(item.address)]),
        ),
      ].map(([id, label]) => ({ id, label })),
    }))
    .filter((file) => file.figure || file.error || file.series.length > 0);
};

/** What is drawn before the reader checks anything: the first trace of every file, and figures. */
export const firstChoices = (
  files: readonly FileSeries[],
  series: readonly FigureSeries[],
): ReadonlySet<string> => {
  const traces = new Set(series.filter((item) => item.points.length > 1).map(choiceOf));
  return new Set(
    files.flatMap((file) =>
      file.figure
        ? [file.path]
        : ((file.series.find((item) => traces.has(item.id)) ?? file.series[0])?.id ?? []),
    ),
  );
};

/**
 * The files the view lists: once read, the sources a reader actually took
 * (a name claim the content check rejected drops out), then the figures.
 * Before the read, every matched file.
 */
export const viewFiles = (
  files: readonly AttemptFile[],
  read: MetricsRead | undefined,
  tables: readonly { path: string; error: string | null }[] = [],
): ViewFile[] => {
  const figures = files.filter(isFigureFile).map((file) => file.relPath);
  const sources = read
    ? read.sources.map((source) => ({ path: source.path, error: source.error ?? null }))
    : files
        .filter((file) => !isFigureFile(file) && !isTableFile(file))
        .map((file) => ({ path: file.relPath, error: null }));
  const data = [...sources, ...tables];
  const paths = [...data.map((source) => source.path), ...figures];
  const colors = fileColors(paths);
  const labels = fileLabels(paths);
  const sizes = new Map(files.map((file) => [file.relPath, file.size ?? null]));
  const errors = new Map(data.map((source) => [source.path, source.error]));
  return paths.map((path) => ({
    path,
    label: labels.get(path) ?? path,
    color: colors.get(path) ?? "",
    size: sizes.get(path) ?? null,
    figure: figures.includes(path),
    error: errors.get(path) ?? null,
  }));
};

interface StateInput {
  attempt: RunAttempt;
  pending: boolean;
  error: string | null;
  read: MetricsRead | undefined;
  allSeries: number;
  figures: number;
  drawn: number;
  task: string | null;
  retry: () => void;
}

/** Loading, failed, nothing to show — or null when there is a figure. */
export const figureState = (input: StateInput): RunViewStateSpec | null => {
  const { attempt, read, figures, retry } = input;
  if (input.pending) return { kind: "loading" };
  const failures = read?.sources.filter((source) => source.error) ?? [];
  const allFailed =
    read !== undefined && read.sources.length > 0 && failures.length === read.sources.length;
  const detail = input.error || (allFailed ? failures[0]?.error : undefined);
  if (figures === 0 && detail) {
    return {
      kind: "error",
      sentence: `MolPlot could not read ${attempt.executionId}.`,
      detail,
      onRetry: retry,
    };
  }
  if (input.allSeries === 0 && figures === 0) {
    return { kind: "empty", title: `No metrics in ${attempt.executionId}` };
  }
  if (input.drawn > 0) return null;
  return input.task
    ? { kind: "empty", title: `No metrics from ${input.task}`, detail: "Choose another task." }
    : { kind: "empty", title: "Nothing checked", detail: "Check a series to draw it." };
};

export interface MolplotFigure {
  files: FileSeries[];
  /** The ids drawn, of series and figures. */
  checked: ReadonlySet<string>;
  tasks: string[];
  /** Some series measured a wall clock. */
  timed: boolean;
  panels: PanelModel[];
  figures: ViewFile[];
  state: RunViewStateSpec | null;
  /** The style as drawn: a task that is gone, or a Time axis nothing measured, falls back. */
  drawn: MolplotStyle;
}

const useAttemptMetrics = (attempt: RunAttempt) => {
  const readerIds = useMetricReaderIds();
  return useQuery(attemptMetricsQueryOptions(attempt, readerIds, attempt.status));
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const combineTexts = (queries: readonly { data?: string; error: Error | null }[]) => ({
  texts: queries.map((query) => query.data),
  errors: queries.map((query) => (query.error ? messageOf(query.error) : null)),
});

/** The attempt's tables, read and split into columns. */
const useTables = (attempt: RunAttempt, matched: readonly AttemptFile[]) => {
  const files = useMemo(() => matched.filter(isTableFile), [matched]);
  const { texts, errors } = useQueries({
    queries: files.map((file) => ({
      ...runFileTextQueryOptions(
        attempt.projectId,
        attempt.experimentId,
        attempt.runId,
        attempt.executionId,
        file.relPath,
      ),
      enabled: (file.size ?? 0) <= MAX_READ_BYTES,
      refetchInterval: metricsRefetchInterval(attempt.status),
    })),
    combine: combineTexts,
  });
  return useMemo(
    () => ({
      files: files.map((file, index) => ({
        path: file.relPath,
        error:
          (file.size ?? 0) > MAX_READ_BYTES
            ? "Too large to chart in the browser."
            : (errors[index] ?? null),
      })),
      series: files.flatMap((file, index) => tableSeries(file.relPath, texts[index] ?? "")),
    }),
    [files, texts, errors],
  );
};

export const useMolplotFigure = (
  attempt: RunAttempt,
  matched: readonly AttemptFile[],
  style: MolplotStyle,
  groupBy: GroupBy,
  /** The reader's own checks; null until they make one. */
  chosen: ReadonlySet<string> | null,
): MolplotFigure => {
  const query = useAttemptMetrics(attempt);
  const tables = useTables(attempt, matched);
  const read = query.data;
  const tasks = useMemo(() => listTasks(read?.records ?? []), [read]);
  const task = style.task !== null && tasks.includes(style.task) ? style.task : null;
  const everySeries = useMemo(
    () => [...figureSeries(read?.sources ?? [], null), ...tables.series],
    [read, tables.series],
  );
  const files = useMemo(
    () => fileChoices(viewFiles(matched, read, tables.files), everySeries),
    [matched, read, tables.files, everySeries],
  );
  const first = useMemo(() => firstChoices(files, everySeries), [files, everySeries]);
  const checked = chosen ?? first;
  const timed = everySeries.some((item) => item.timed);
  const time = timed && style.x === "time";
  const panels = useMemo(() => {
    const colors = new Map(files.map((file) => [file.path, file.color]));
    const labels = new Map(files.map((file) => [file.path, file.label]));
    const ofTask = task
      ? figureSeries(read?.sources ?? [], task).map((item) => item.id)
      : everySeries.map((item) => item.id);
    const inTask = new Set(ofTask);
    // A table has no task and no clock: neither choice hides it.
    const shown = foldSpreads(everySeries).filter(
      (item) =>
        checked.has(choiceOf(item)) &&
        (item.x !== undefined || (inTask.has(item.id) && (!time || item.timed))),
    );
    return groupPanels(shown, groupBy, colors, labels);
  }, [files, everySeries, read, task, checked, time, groupBy]);
  const figures = files.filter((file) => file.figure && checked.has(file.path));
  const state = figureState({
    attempt,
    pending: query.isPending,
    error: query.error ? messageOf(query.error) : null,
    read,
    allSeries: everySeries.length,
    figures: files.filter((file) => file.figure).length,
    drawn: panels.length + figures.length,
    task,
    retry: () => void query.refetch(),
  });
  const drawn = useMemo(
    (): MolplotStyle => ({ ...style, task, x: time ? "time" : "step" }),
    [style, task, time],
  );
  return { files, checked, tasks, timed, panels, figures, state, drawn };
};
