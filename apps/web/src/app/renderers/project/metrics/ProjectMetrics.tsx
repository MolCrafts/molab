/**
 * Project · Metrics: a saved view lays one metric per panel out for every
 * value of a parameter ("PEO size scan": a row per system), with one overlay
 * chart above the rows. Rows by, Shared x and the panels are the view's, kept
 * in the project record (`config.metrics_views`). The Readers button opens
 * the readers ingest uses. No tables: each curve ends in its plot.
 */
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Link,
  makeStyles,
  Option,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Switch,
  tokens,
} from "@fluentui/react-components";
import { AddRegular, DocumentRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { MetricsPanel, MetricsView } from "@/api/projects";
import { runPath } from "@/app/entities/paths";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { ProblemIcon, StatusIcon } from "@/components/workbench/StatusBadge";
import { isLogByDefault, runJobId } from "@/lib/format";
import { useChartColors } from "@/lib/use-chart-colors";
import type { ScalarSeries } from "@/plugins/molplot/scalar-series";
import { CommandLine } from "./CommandLine";
import { MetricChart } from "./MetricChart";
import {
  type ChartLine,
  chartRows,
  defaultView,
  kindCaption,
  type MetricsRow,
  type MetricsRun,
  metricsRunsOf,
  panelTitle,
  rowParameters,
  rowRuns,
  rowsOf,
  runFor,
  runQualifier,
  scopedRuns,
  selectLines,
  unionExtent,
  xExtent,
} from "./projectMetricsModel";
import { ReadersPanel } from "./ReadersPanel";
import { useMetricsViews, useReaders, useRunsSeries } from "./useProjectMetrics";

const OVERLAY_HEIGHT = 150;
const PANEL_HEIGHT = 140;

const useLayoutStyles = makeStyles({
  root: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalL,
    paddingBlock: `${tokens.spacingVerticalXL} ${tokens.spacingVerticalXXL}`,
    paddingInline: tokens.spacingHorizontalXXL,
    minWidth: 0,
  },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
  },
  control: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  dropdown: { minWidth: "7rem" },
  spacer: { flexGrow: 1 },
  heading: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: tokens.spacingHorizontalS,
    margin: 0,
  },
  title: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  grid: {
    display: "grid",
    columnGap: tokens.spacingHorizontalXXL,
    alignItems: "start",
  },
  head: {
    display: "contents",
  },
  headCell: {
    paddingBlock: tokens.spacingVerticalS,
    borderBlockEndWidth: tokens.strokeWidthThin,
    borderBlockEndStyle: "solid",
    borderBlockEndColor: tokens.colorNeutralStroke2,
  },
  row: { display: "contents" },
  cell: {
    minWidth: 0,
    paddingBlock: tokens.spacingVerticalM,
    borderBlockEndWidth: tokens.strokeWidthThin,
    borderBlockEndStyle: "solid",
    borderBlockEndColor: tokens.colorNeutralStroke2,
    alignSelf: "stretch",
  },
  system: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  name: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  dot: {
    width: "8px",
    height: "8px",
    borderRadius: tokens.borderRadiusCircular,
    flexShrink: 0,
  },
  run: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
  },
  job: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
  },
  note: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minHeight: `${PANEL_HEIGHT}px`,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  planned: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  addForm: { display: "grid", gap: tokens.spacingVerticalM, width: "18rem" },
  empty: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    paddingBlock: tokens.spacingVerticalXXL,
    maxWidth: "36rem",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
});

export interface ProjectMetricsProps {
  projectId: string;
  projectName: string;
  /** Every run of the project (the workspace run inventory). */
  rows: readonly WorkspaceRunRow[];
  loading: boolean;
  writeDeniedReason?: string | null;
}

/** The lines of one panel in one row, coloured by its job. */
const panelLines = (
  panel: MetricsPanel,
  item: MetricsRun | null,
  series: ReadonlyMap<string, ScalarSeries[]>,
  rowColor: string,
  temperature: (kelvin: number) => string,
): ChartLine[] => {
  if (!item) return [];
  const selected = selectLines(panel.metric, series.get(item.run.id) ?? []);
  let rank = 0;
  return selected.map((line) => {
    const hot = line.kelvin !== null;
    const dash = hot ? rank++ % 3 : 0;
    return {
      id: `${item.run.id}:${line.key}`,
      label: line.label,
      color: hot ? temperature(line.kelvin as number) : rowColor,
      dash,
      line,
    };
  });
};

export const ProjectMetrics = ({
  projectId,
  projectName,
  rows,
  loading,
  writeDeniedReason,
}: ProjectMetricsProps): JSX.Element => {
  const styles = useLayoutStyles();
  const colors = useChartColors();
  const navigate = useNavigate();
  const { query: viewsQuery, save } = useMetricsViews(projectId);
  const readers = useReaders(projectId);
  const [readersOpen, setReadersOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [adopting, setAdopting] = useState<string | null>(null);

  const runs = useMemo(() => metricsRunsOf(rows), [rows]);
  const saved = viewsQuery.data ?? [];
  const view: MetricsView =
    saved.find((item) => item.name === picked) ?? saved[0] ?? defaultView(runs);
  const inScope = useMemo(() => scopedRuns(view, runs), [view, runs]);
  const metricRows = useMemo(() => rowsOf(view, inScope), [view, inScope]);
  const parameters = useMemo(() => rowParameters(inScope), [inScope]);
  const panels = view.panels ?? [];
  const overlay = view.overlay ?? null;

  // Every run some panel reads, once.
  const reading = useMemo(() => {
    const byId = new Map<string, MetricsRun>();
    for (const row of metricRows) {
      if (row.planned) continue;
      for (const item of rowRuns(view, inScope, row.value)) byId.set(item.run.id, item);
    }
    return [...byId.values()];
  }, [metricRows, view, inScope]);
  const { byRun, pending, failed } = useRunsSeries(reading);

  const writeView = (next: MetricsView): void => {
    if (writeDeniedReason) return;
    const others = saved.filter((item) => item.name !== view.name);
    const index = saved.findIndex((item) => item.name === view.name);
    const views =
      index < 0 ? [...others, next] : saved.map((item, i) => (i === index ? next : item));
    save.mutate(views);
    setPicked(next.name);
  };

  const rowColor = (row: MetricsRow): string => colors.category(row.index);
  const cellLines = (panel: MetricsPanel, row: MetricsRow) =>
    panelLines(
      panel,
      runFor(view, inScope, row.value, panel),
      byRun,
      rowColor(row),
      colors.temperature,
    );

  // Shared x: one x range per column, across its rows.
  const domains = panels.map((panel) =>
    view.sharedX
      ? unionExtent(
          metricRows
            .filter((row) => !row.planned)
            .map((row) => xExtent(chartRows(cellLines(panel, row), panel.xPerStep, panel.unit))),
        )
      : null,
  );

  const overlayLines: ChartLine[] = overlay
    ? metricRows
        .filter((row) => !row.planned)
        .flatMap((row) =>
          panelLines(
            overlay,
            runFor(view, inScope, row.value, overlay),
            byRun,
            rowColor(row),
            colors.temperature,
          ).map((line) => ({ ...line, label: row.value, legend: row.value })),
        )
    : [];

  const readerCount = readers.data?.length;
  const columns = `minmax(9rem, 13rem) repeat(${Math.max(panels.length, 1)}, minmax(0, 1fr))`;

  const toolbar = (
    <div className={styles.toolbar} role="toolbar" aria-label="Metrics view">
      <span className={styles.control}>
        View
        <Dropdown
          appearance="underline"
          size="small"
          className={styles.dropdown}
          aria-label="View"
          value={view.name}
          selectedOptions={[view.name]}
          onOptionSelect={(_, data) => setPicked(data.optionValue ?? null)}
        >
          {(saved.length ? saved : [view]).map((item) => (
            <Option key={item.name} value={item.name}>
              {item.name}
            </Option>
          ))}
        </Dropdown>
      </span>
      <span className={styles.control}>
        Rows by
        <Dropdown
          appearance="underline"
          size="small"
          className={styles.dropdown}
          aria-label="Rows by"
          value={view.rowsBy}
          selectedOptions={[view.rowsBy]}
          disabled={Boolean(writeDeniedReason)}
          onOptionSelect={(_, data) =>
            data.optionValue && writeView({ ...view, rowsBy: data.optionValue })
          }
        >
          {[...new Set([view.rowsBy, ...parameters])].map((key) => (
            <Option key={key} value={key}>
              {key}
            </Option>
          ))}
        </Dropdown>
      </span>
      <Switch
        label="Shared x"
        checked={Boolean(view.sharedX)}
        disabled={Boolean(writeDeniedReason)}
        onChange={(_, data) => writeView({ ...view, sharedX: data.checked })}
      />
      <span className={styles.spacer} />
      <Button icon={<DocumentRegular />} onClick={() => setReadersOpen(true)}>
        {readerCount === undefined ? "Readers" : `Readers ${readerCount}`}
      </Button>
      <AddPanel
        runs={reading.length ? reading : inScope}
        series={byRun}
        disabledReason={writeDeniedReason ?? null}
        onAdd={(panel) => writeView({ ...view, panels: [...panels, panel] })}
      />
    </div>
  );

  const body =
    loading || viewsQuery.isPending ? (
      <WorkbenchOperationState kind="loading" title="Loading metrics…" skeletonRows={4} />
    ) : metricRows.length === 0 || (panels.length === 0 && !overlay) ? (
      <div className={styles.empty}>
        <strong>{panels.length === 0 ? "No panels yet" : `No run has a ${view.rowsBy}`}</strong>
        <span>
          {panels.length === 0
            ? `Add a panel to plot one metric for every ${view.rowsBy}.`
            : `Rows come from the ${view.rowsBy} parameter of the runs; pick another in Rows by.`}
        </span>
      </div>
    ) : (
      <>
        {overlay && overlayLines.length > 0 ? (
          <section aria-label={panelTitle(overlay)}>
            <h2 className={styles.heading}>
              <span className={styles.title}>{panelTitle(overlay)}</span>
              <span className={styles.caption}>
                {overlayLines.some((line) => line.line.spread && line.line.dot)
                  ? `mean ± sd at each evaluation, one line per ${view.rowsBy}`
                  : `one line per ${view.rowsBy}`}
              </span>
            </h2>
            <MetricChart
              label={panelTitle(overlay)}
              lines={overlayLines}
              height={OVERLAY_HEIGHT}
              log={isLogByDefault(overlay.metric)}
              xTitle={overlay.xTitle}
              xPerStep={overlay.xPerStep}
              unit={overlay.unit}
            />
          </section>
        ) : null}
        <section
          className={styles.grid}
          style={{ gridTemplateColumns: columns }}
          aria-label={`Rows by ${view.rowsBy}`}
        >
          <div className={styles.head} role="presentation">
            <div className={styles.headCell}>
              <span className={styles.title}>{capitalise(view.rowsBy)}</span>
            </div>
            {panels.map((panel) => (
              <div key={`${panel.metric}:${panel.source}`} className={styles.headCell}>
                <h3 className={styles.heading}>
                  <span className={styles.title}>{panelTitle(panel)}</span>
                  {panel.source ? (
                    <span className={styles.caption}>{kindCaption(panel.source)}</span>
                  ) : null}
                </h3>
              </div>
            ))}
          </div>
          {metricRows.map((row) =>
            row.planned ? (
              <div key={row.value} className={styles.row}>
                <div className={styles.cell}>
                  <div className={styles.system}>
                    <span className={styles.name}>{row.value}</span>
                    <span>planned</span>
                  </div>
                </div>
                <div className={styles.cell} style={{ gridColumn: `2 / span ${panels.length}` }}>
                  <div className={styles.planned}>
                    Not adopted into molab yet
                    <Button size="small" onClick={() => setAdopting(row.value)}>
                      Adopt run…
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div key={row.value} className={styles.row}>
                <div className={styles.cell}>
                  <div className={styles.system}>
                    <span className={styles.name}>
                      <span
                        aria-hidden
                        className={styles.dot}
                        style={{ backgroundColor: rowColor(row) }}
                      />
                      {row.value}
                    </span>
                    {rowRuns(view, inScope, row.value).map((item) => {
                      const qualifier = runQualifier(item, row.value);
                      const job = runJobId(item.run.parameters);
                      return (
                        <span key={item.run.id} className={styles.run}>
                          <StatusIcon status={item.status} />
                          <Link
                            className={styles.job}
                            href={runPath(item.run.projectId, item.run.experimentId, item.run.id)}
                            onClick={(event) => {
                              event.preventDefault();
                              void navigate(
                                runPath(item.run.projectId, item.run.experimentId, item.run.id),
                              );
                            }}
                          >
                            {job || item.kind || item.run.name}
                          </Link>
                          {qualifier ? <span>· {qualifier}</span> : null}
                        </span>
                      );
                    })}
                  </div>
                </div>
                {panels.map((panel, index) => {
                  const item = runFor(view, inScope, row.value, panel);
                  const lines = cellLines(panel, row);
                  const label = `${panelTitle(panel)} · ${row.value}`;
                  return (
                    <div key={`${panel.metric}:${panel.source}`} className={styles.cell}>
                      {!item ? (
                        <div className={styles.note}>
                          {panel.source ? `No ${panel.source} run` : "No run"}
                        </div>
                      ) : failed.has(item.run.id) ? (
                        <div className={styles.note}>
                          <ProblemIcon detail="The run's files could not be read." />
                          Could not read this run's files.
                        </div>
                      ) : pending.has(item.run.id) ? (
                        <div className={styles.note}>Reading…</div>
                      ) : lines.length === 0 ? (
                        <div className={styles.note}>No {panel.metric} series in this run.</div>
                      ) : (
                        <MetricChart
                          label={label}
                          lines={lines}
                          height={PANEL_HEIGHT}
                          log={isLogByDefault(panel.metric)}
                          xTitle={panel.xTitle}
                          xPerStep={panel.xPerStep}
                          unit={panel.unit}
                          xDomain={domains[index]}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ),
          )}
        </section>
      </>
    );

  const adoptExperiment = view.experiments?.[0] ?? "EXPERIMENT";
  return (
    <div className={styles.root}>
      {toolbar}
      {body}
      <ReadersPanel
        projectId={projectId}
        projectName={projectName}
        open={readersOpen}
        onOpenChange={setReadersOpen}
        writeDeniedReason={writeDeniedReason ?? null}
      />
      <Dialog open={adopting !== null} onOpenChange={(_, data) => !data.open && setAdopting(null)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Adopt a run for {adopting}</DialogTitle>
            <DialogContent>
              <p>
                A job that ran outside molab joins the project with its log, job script and source.
                Run this where the job's files are:
              </p>
              <CommandLine
                label="adopt command"
                command={`molab runs adopt RUN -p ${projectName} -e ${adoptExperiment} --params '${JSON.stringify({ [view.rowsBy]: adopting })}' --log FILE --job FILE --source FILE`}
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setAdopting(null)}>Close</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
};

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Add panel: a metric the rows' runs logged, from runs of one kind. */
const AddPanel = ({
  runs,
  series,
  disabledReason,
  onAdd,
}: {
  runs: readonly MetricsRun[];
  series: ReadonlyMap<string, ScalarSeries[]>;
  disabledReason: string | null;
  onAdd: (panel: MetricsPanel) => void;
}): JSX.Element => {
  const styles = useLayoutStyles();
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const kinds = [
    ...new Set(runs.map((item) => item.kind).filter((kind): kind is string => !!kind)),
  ];
  const keys = [
    ...new Set(
      runs
        .filter((item) => !source || item.kind === source)
        .flatMap((item) => (series.get(item.run.id) ?? []).map((entry) => entry.key))
        .filter((key) => !key.endsWith("_sd")),
    ),
  ].sort();
  return (
    <Popover open={open} onOpenChange={(_, data) => setOpen(data.open)} positioning="below-end">
      <PopoverTrigger disableButtonEnhancement>
        <Button
          icon={<AddRegular />}
          disabled={Boolean(disabledReason)}
          title={disabledReason ?? undefined}
        >
          Add panel
        </Button>
      </PopoverTrigger>
      <PopoverSurface aria-label="Add panel">
        <form
          className={styles.addForm}
          onSubmit={(event) => {
            event.preventDefault();
            if (!metric) return;
            onAdd({ metric, source });
            setOpen(false);
            setMetric(null);
          }}
        >
          <Field label="From runs of kind">
            <Dropdown
              appearance="underline"
              placeholder="Any kind"
              value={source ?? "Any kind"}
              selectedOptions={[source ?? ""]}
              onOptionSelect={(_, data) => setSource(data.optionValue || null)}
            >
              <Option value="">Any kind</Option>
              {kinds.map((kind) => (
                <Option key={kind} value={kind}>
                  {kind}
                </Option>
              ))}
            </Dropdown>
          </Field>
          <Field
            label="Metric"
            hint={keys.length ? undefined : "The rows' runs have no series read yet."}
          >
            <Dropdown
              appearance="underline"
              placeholder="Pick a series"
              value={metric ?? ""}
              selectedOptions={metric ? [metric] : []}
              onOptionSelect={(_, data) => setMetric(data.optionValue ?? null)}
            >
              {keys.map((key) => (
                <Option key={key} value={key}>
                  {key}
                </Option>
              ))}
            </Dropdown>
          </Field>
          <Button appearance="primary" type="submit" disabled={!metric}>
            Add panel
          </Button>
        </form>
      </PopoverSurface>
    </Popover>
  );
};
