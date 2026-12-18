/**
 * The monitor of one attempt: its workflow with each task's status, elapsed
 * time and reported progress, and the scalars its tasks report, drawn as they
 * arrive. Metric samples group by the `task` tag molab supplies; a sample
 * carrying `tags.progress_total` gives its task a progress bar. While the
 * attempt is active the monitor reads new samples every five seconds; once it
 * ends it reads the final samples once. Results holds what the attempt left:
 * its registered figures and images and its summary values.
 *
 * The run page shows it as its Monitor view.
 */

import {
  Button,
  makeStyles,
  mergeClasses,
  Select,
  shorthands,
  Tab,
  TabList,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DataLineRegular, DismissRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { VegaLiteView } from "@molcrafts/ui-vega-lite";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { assetsApi } from "@/api/assets";
import type { ManagedAssetResponse } from "@/api/generated/models/ManagedAssetResponse";
import { runsApi } from "@/api/runs";
import { TemplateCard } from "@/app/components/entity";
import { asSpec } from "@/app/components/entity/gauges/vega/common";
import { metricItems, metricValue, reportedTaskProgress } from "@/app/renderers/run/runMetrics";
import { runTasks, taskClockRows, taskCounts } from "@/app/renderers/run/runTasks";
import { TaskClock } from "@/app/renderers/run/TaskClock";
import { executionSummary } from "@/app/state/api";
import { assetKeys, journalRefetchInterval, runKeys } from "@/app/state/entityQueries";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import {
  listMetricReaderContributions,
  useContributionGeneration,
} from "@/lib/contribution-runtime";
import { formatDuration } from "@/lib/format";
import { isPluginEnabled } from "@/lib/plugin-preferences";
import { figureSeries, fileColors, fileLabels, groupPanels } from "@/plugins/molplot/figure-model";
import { SeriesPanel } from "@/plugins/molplot/MolplotPanels";
import { DEFAULT_STYLE } from "@/plugins/molplot/panel-data";
import { parseFigure } from "@/plugins/molplot/panel-spec";
import { readExecutionMetrics } from "@/plugins/molplot/read-metrics";
import { taskOf } from "@/plugins/molplot/scalar-series";
import { ensureInternalPlugin } from "@/plugins/runtime";
import { FlowgramCanvas, type NodeReadout } from "@/plugins/workflow/flowgram-canvas";
import { buildFlowgramDocument, normalizeTaskGraph } from "@/plugins/workflow/flowgram-document";

/** How often an active attempt's samples, journal and results are read again. */
export const MONITOR_INTERVAL = 5000;
/** The file molab writes the task-reported metrics to. */
export const REPORTED_SOURCE = "metrics.mlp.jsonl";
/** Points per curve: the latest window of each series. */
const WINDOW = 256;
const STYLE = { ...DEFAULT_STYLE, smoothing: 0 };
const FIGURE_TYPE = /^application\/vnd\.vegalite(?:\.v\d+)?\+json$/i;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

const useLayoutStyles = makeStyles({
  root: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalM,
    minWidth: "0",
    boxSizing: "border-box",
    padding: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
  },
  page: {
    height: "100%",
    overflow: "auto",
    padding: tokens.spacingHorizontalL,
  },
  bar: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomColor: tokens.colorNeutralStroke2,
  },
  facts: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  fact: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  canvas: {
    minWidth: "0",
    height: "20rem",
    overflow: "hidden",
    ...shorthands.border(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusMedium,
  },
  canvasSingle: {
    height: "10rem",
  },
  head: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  title: {
    minWidth: "0",
    margin: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  icon: {
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  step: {
    marginLeft: "auto",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  panels: {
    display: "grid",
    minWidth: "0",
    gap: tokens.spacingVerticalM,
  },
  panelStep: {
    margin: "0",
    paddingTop: tokens.spacingVerticalXXS,
    textAlign: "right",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  quiet: {
    margin: "0",
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
  results: {
    display: "grid",
    gap: tokens.spacingVerticalS,
  },
  image: {
    display: "block",
    width: "100%",
    height: "auto",
  },
  values: {
    margin: "0",
    "& > div + div": {
      borderTopStyle: "solid",
      borderTopWidth: tokens.strokeWidthThin,
      borderTopColor: tokens.colorNeutralStroke2,
    },
  },
  valueRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase300,
  },
  valueKey: {
    wordBreak: "break-all",
    color: tokens.colorNeutralForeground2,
  },
  valueFigure: {
    margin: "0",
    fontFamily: tokens.fontFamilyMonospace,
    fontVariantNumeric: "tabular-nums",
  },
});

type Ids = readonly [projectId: string, experimentId: string, runId: string, executionId: string];

const RegisteredFigure = ({ asset }: { asset: ManagedAssetResponse }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const query = useQuery({
    queryKey: [...assetKeys.detail(asset.id), "vega-lite", asset.digest],
    queryFn: async () => {
      const { text } = await assetsApi.getText(asset.id, Number.POSITIVE_INFINITY);
      return asSpec(parseFigure(text));
    },
    staleTime: Number.POSITIVE_INFINITY,
  });
  return (
    <TemplateCard title={asset.title} readout={asset.task ?? undefined}>
      {query.data ? (
        <VegaLiteView label={asset.title} labelHidden spec={query.data} renderer="svg" />
      ) : query.error ? (
        <ErrorBar sentence="Could not load the figure." detail={query.error.message} />
      ) : (
        <p role="status" className={layoutStyles.quiet}>
          Loading chart…
        </p>
      )}
    </TemplateCard>
  );
};

/** What the attempt left: its registered figures and images, and its summary values. */
const MonitorResults = ({ ids, active }: { ids: Ids; active: boolean }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const outputs = useQuery({
    queryKey: [...runKeys.outputs(...ids), active ? "active" : "sealed"],
    queryFn: () => runsApi.getExecutionOutputs(...ids),
    refetchInterval: active ? MONITOR_INTERVAL : false,
    refetchIntervalInBackground: false,
  });
  const results = metricItems(outputs.data?.results as Record<string, unknown> | undefined, []);
  const assets = outputs.data?.assets ?? [];
  const figures = assets.filter((asset) => FIGURE_TYPE.test(asset.mediaType ?? ""));
  const images = assets.filter((asset) => IMAGE_TYPES.includes(asset.mediaType ?? ""));
  return (
    <div className={layoutStyles.results}>
      {outputs.isPending ? (
        <p role="status" className={layoutStyles.quiet}>
          Loading results…
        </p>
      ) : null}
      {outputs.error ? (
        <ErrorBar sentence="Could not load results." detail={outputs.error.message} />
      ) : null}
      {figures.map((asset) => (
        <RegisteredFigure key={asset.id} asset={asset} />
      ))}
      {images.map((asset) => (
        <TemplateCard key={asset.id} title={asset.title} readout={asset.task ?? undefined}>
          <img
            className={layoutStyles.image}
            src={assetsApi.downloadUrl(asset.id)}
            alt={asset.title}
          />
        </TemplateCard>
      ))}
      {results.length > 0 ? (
        <TemplateCard title="Result values">
          <dl className={layoutStyles.values}>
            {results.map((item) => (
              <div key={item.id} className={layoutStyles.valueRow}>
                <dt className={layoutStyles.valueKey}>{item.label}</dt>
                <dd className={layoutStyles.valueFigure}>{metricValue(item)}</dd>
              </div>
            ))}
          </dl>
        </TemplateCard>
      ) : null}
      {outputs.isSuccess && figures.length + images.length + results.length === 0 ? (
        <p className={layoutStyles.quiet}>No results yet</p>
      ) : null}
    </div>
  );
};

export interface ExecutionMonitorProps {
  ids: Ids;
}

export const ExecutionMonitor = ({ ids }: ExecutionMonitorProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const [projectId, experimentId, runId, executionId] = ids;

  const record = useQuery({
    queryKey: [...runKeys.all, ...ids, "record"],
    queryFn: () => runsApi.getExecution(...ids),
    refetchInterval: (query) => journalRefetchInterval(query.state.data?.status),
    refetchIntervalInBackground: false,
  });
  const active = journalRefetchInterval(record.data?.status) !== false;
  // The move to a sealed attempt reads its final samples and outputs once.
  const phase = active ? "active" : "sealed";
  const cadence = {
    enabled: Boolean(record.data),
    refetchInterval: active ? MONITOR_INTERVAL : (false as const),
    refetchIntervalInBackground: false,
  };
  // A monitor can open before plugin discovery settles; a reader that arrives
  // later must still refresh the measurements of a sealed attempt.
  useContributionGeneration();
  const readerIds = listMetricReaderContributions().map((reader) => reader.id);
  const metrics = useQuery({
    ...cadence,
    queryKey: [...runKeys.metrics(...ids), "monitor", phase, readerIds],
    queryFn: async () => {
      if (isPluginEnabled("molrs")) await ensureInternalPlugin("molrs");
      return readExecutionMetrics({ projectId, experimentId, runId, executionId });
    },
  });
  const journal = useQuery({
    ...cadence,
    queryKey: [...runKeys.journal(...ids), phase],
    queryFn: async () => (await runsApi.getRunExecution(...ids)).workflow ?? null,
  });
  const attempt = record.data ? executionSummary(record.data) : null;
  const now = record.dataUpdatedAt;
  const graph = useMemo(
    () => (journal.data ? normalizeTaskGraph(journal.data) : null),
    [journal.data],
  );
  const tasks = runTasks(graph, journal.data, attempt, now);
  const counts = taskCounts(tasks);
  const canvas = useMemo(() => (graph ? buildFlowgramDocument(graph) : null), [graph]);
  const graphEnabled = isPluginEnabled("workflow");
  const [choice, selectTask] = useState<string | null | undefined>();
  const records = metrics.data?.records;
  const progress = useMemo(() => reportedTaskProgress(records ?? []), [records]);
  const reported = useMemo(() => new Set(records?.map(taskOf)), [records]);
  // Until a node is picked, follow the running task, else the first that reported.
  const suggested =
    tasks.find((task) => task.status === "running" || task.status === "finalizing") ??
    tasks.find((task) => reported.has(task.id));
  const selected =
    !graphEnabled || choice === null
      ? null
      : (tasks.find((task) => task.id === choice) ?? suggested ?? null);
  const readouts = new Map<string, NodeReadout>(
    tasks.map((task) => [
      task.id,
      {
        title: task.label,
        status: task.status,
        selected: selected?.id === task.id,
        execution: {
          elapsed: task.seconds === null ? null : formatDuration(task.seconds),
          progress: progress.get(task.id),
        },
      },
    ]),
  );
  const taskId = selected?.id ?? null;
  const sources = useMemo(
    () =>
      metrics.data?.sources.filter((source) =>
        source.records.some(
          (item) =>
            item.t === "scalar" && Number.isFinite(item.v) && (!taskId || taskOf(item) === taskId),
        ),
      ) ?? [],
    [metrics.data, taskId],
  );
  const paths = useMemo(() => sources.map((source) => source.path), [sources]);
  const names = useMemo(() => fileLabels(paths), [paths]);
  const [chosen, choose] = useState("");
  // The task-reported scalars by default; other plottable sources stay a choice.
  const source =
    sources.find((item) => item.path === chosen) ??
    sources.find((item) => item.path === REPORTED_SOURCE) ??
    sources[0];
  const panels = useMemo(() => {
    if (!source) return [];
    const series = figureSeries([source], taskId).map((item) => ({
      ...item,
      points: item.points.slice(-WINDOW),
    }));
    return groupPanels(series, "quantity", fileColors(paths), names);
  }, [names, paths, source, taskId]);
  const lastSteps = panels.map((panel) => panel.lines[0]?.series.points.at(-1)?.step);
  const commonStep = lastSteps.every((step) => step === lastSteps[0]) ? lastSteps[0] : undefined;
  const errors = [record.error, metrics.error].flatMap((error) => (error ? [error.message] : []));
  for (const item of metrics.data?.sources ?? []) {
    if (item.error) errors.push(`${item.path} · ${item.error}`);
  }
  const [view, setView] = useState<"monitor" | "results">("monitor");

  const measurements = (
    <section aria-label="Metrics" className={layoutStyles.panels}>
      <header className={layoutStyles.head}>
        <DataLineRegular aria-hidden className={layoutStyles.icon} />
        <h2 className={layoutStyles.title} title={selected?.label}>
          {selected?.label ?? "All nodes"}
        </h2>
        {selected ? (
          <Tooltip content="Show metrics for all nodes" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<DismissRegular />}
              onClick={() => selectTask(null)}
            />
          </Tooltip>
        ) : null}
        {commonStep !== undefined ? (
          <span className={layoutStyles.step}>step {commonStep.toLocaleString()}</span>
        ) : null}
      </header>
      {paths.length > 1 ? (
        <Select
          appearance="underline"
          aria-label="Metric source"
          value={source?.path}
          onChange={(_, data) => choose(data.value)}
        >
          {paths.map((path) => (
            <option key={path} value={path}>
              {path === REPORTED_SOURCE ? "Task-reported metrics" : names.get(path)}
            </option>
          ))}
        </Select>
      ) : null}
      <div className={layoutStyles.panels}>
        {panels.map((panel) => (
          <div key={panel.id}>
            <SeriesPanel panel={panel} style={STYLE} wide={false} />
            {commonStep === undefined ? (
              <p className={layoutStyles.panelStep}>
                step {panel.lines[0]?.series.points.at(-1)?.step}
              </p>
            ) : null}
          </div>
        ))}
      </div>
      {[...new Set(errors)].map((message) => (
        <ErrorBar key={message} sentence="Could not load metrics." detail={message} />
      ))}
      {metrics.isPending && record.data && errors.length === 0 ? (
        <p role="status" className={layoutStyles.quiet}>
          Loading metrics…
        </p>
      ) : null}
      {metrics.isSuccess && panels.length === 0 && errors.length === 0 ? (
        <p role="status" className={layoutStyles.quiet}>
          {active
            ? "Waiting for samples…"
            : selected
              ? "No metrics for this node"
              : "No metrics yet"}
        </p>
      ) : null}
    </section>
  );

  return (
    <section
      aria-label="Run monitor"
      className={mergeClasses(layoutStyles.root, layoutStyles.page)}
    >
      <div className={layoutStyles.bar}>
        <TabList
          size="small"
          aria-label="Monitor views"
          selectedValue={view}
          onTabSelect={(_, data) => setView(data.value as "monitor" | "results")}
        >
          <Tab value="monitor">Monitor</Tab>
          <Tab value="results">Results</Tab>
        </TabList>
        <div className={layoutStyles.facts}>
          {counts.total > 0 ? (
            <span className={layoutStyles.fact}>
              {counts.succeeded} of {counts.total} nodes completed
            </span>
          ) : null}
          <span
            className={layoutStyles.fact}
            title={active ? "Running; updates every 5 seconds" : (attempt?.status ?? "Loading")}
          >
            {attempt ? <StatusIcon status={attempt.status} /> : null}
            {executionId}
          </span>
        </div>
      </div>
      {view === "monitor" ? (
        <>
          <section aria-label="Workflow">
            {graphEnabled && canvas && canvas.nodes.length > 0 ? (
              <div
                className={mergeClasses(
                  layoutStyles.canvas,
                  canvas.nodes.length === 1 && layoutStyles.canvasSingle,
                )}
              >
                <FlowgramCanvas
                  key={JSON.stringify([
                    canvas.nodes.map((node) => node.id),
                    canvas.edges.map((edge) => [edge.sourceNodeID, edge.targetNodeID]),
                  ])}
                  document={canvas}
                  nodeReadouts={readouts}
                  focus={selected?.id}
                  onNodeClick={selectTask}
                />
              </div>
            ) : tasks.length > 0 ? (
              <TaskClock rows={taskClockRows(tasks, attempt)} compact />
            ) : null}
            {journal.error ? (
              <ErrorBar sentence="Could not load node records." detail={journal.error.message} />
            ) : tasks.length === 0 ? (
              <p className={layoutStyles.quiet}>
                {journal.isLoading ? "Loading nodes…" : "No node records yet"}
              </p>
            ) : null}
          </section>
          {measurements}
        </>
      ) : attempt ? (
        <MonitorResults ids={ids} active={active} />
      ) : record.error ? (
        <ErrorBar sentence="Could not load the attempt." detail={record.error.message} />
      ) : (
        <p role="status" className={layoutStyles.quiet}>
          Loading…
        </p>
      )}
    </section>
  );
};
