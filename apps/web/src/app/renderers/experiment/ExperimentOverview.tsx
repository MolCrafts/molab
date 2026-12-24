/**
 * Experiment · Overview: its runs as one whole (donut, counts, times), what
 * needs a person, what is running now and, for a large sweep, the outcomes by
 * one parameter. An experiment with no runs says how to start.
 */

import { ResponsiveContainer, VerticalStackedBarChart } from "@fluentui/react-charts";
import {
  Body1,
  Button,
  makeStyles,
  Subtitle2,
  ToggleButton,
  tokens,
} from "@fluentui/react-components";
import { type JSX, useMemo, useState } from "react";
import {
  BarGroup,
  BarPick,
  countsOf,
  countWord,
  StatusBand,
  statusFill,
  ViewScroll,
  ViewSection,
} from "@/app/components/entity/view";
import { CommandBlock } from "@/app/renderers/experiment/CommandBlock";
import type { ParameterKey } from "@/app/renderers/experiment/experimentParamsModel";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { AttentionSection } from "@/app/renderers/overview/AttentionSection";
import { RunningNow } from "@/app/renderers/overview/RunningNow";
import {
  computeSeconds,
  groupingParameters,
  medianSeconds,
  timeLeft,
} from "@/app/renderers/overview/scopeOverview";
import { runTitles } from "@/app/runs/runTitle";
import type { StatusKey } from "@/app/status/vocabulary";
import { plot } from "@/lib/chart-tokens";
import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";

/** From here on the runs are too many to count by eye, and columns by parameter say more. */
const MANY_RUNS = 50;
/** More parameters than this choose from a menu instead of buttons. */
const BUTTON_PARAMETERS = 4;

const useStyles = makeStyles({
  split: {
    display: "grid",
    gridTemplateColumns: `minmax(0, 1fr) ${ui.measure.sidebar}`,
    [ui.media.stacked]: { gridTemplateColumns: "minmax(0, 1fr)" },
  },
  chart: { height: `${plot.frame.large}px` },
  empty: {
    display: "grid",
    justifyItems: "start",
    rowGap: tokens.spacingVerticalM,
    maxWidth: ui.measure.text,
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  emptyTitle: { margin: 0 },
});

export interface ExperimentOverviewProps {
  facts: readonly RunFacts[];
  writeDeniedReason?: string | null;
  /** Open the Runs tab narrowed to one status. */
  onOpenRuns: (status: StatusKey) => void;
  onOpenRun: (runId: string) => void;
  onResume: (fact: RunFacts) => void;
  onOpenWorkflow: () => void;
  onRecordJob: () => void;
  onChanged: () => void;
}

const NoRuns = ({
  onOpenWorkflow,
  onRecordJob,
}: Pick<ExperimentOverviewProps, "onOpenWorkflow" | "onRecordJob">): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.empty}>
      <Subtitle2 as="h2" className={styles.emptyTitle}>
        No runs
      </Subtitle2>
      <Body1>
        Nothing has run here yet. Run the workflow, or record a job that ran outside molab.
      </Body1>
      <CommandBlock code="molab run workflow.py" />
      <BarGroup>
        <Button onClick={onOpenWorkflow}>Open workflow</Button>
        <Button onClick={onRecordJob}>Record a finished job…</Button>
      </BarGroup>
    </div>
  );
};

/** The outcomes by one parameter, a column per value; only a large sweep draws it. */
const RunsBy = ({ parameters }: { parameters: readonly ParameterKey[] }): JSX.Element | null => {
  const styles = useStyles();
  const [picked, setPicked] = useState<string | null>(null);
  const shown = parameters.find((entry) => entry.key === picked) ?? parameters[0];
  const data = useMemo(
    () =>
      (shown?.values ?? []).map(({ text, runs }) => ({
        xAxisPoint: text,
        chartData: countsOf(runs.map((run) => run.status)).map(({ status, count }) => ({
          legend: countWord(status),
          data: count,
          color: statusFill(status),
        })),
      })),
    [shown],
  );
  if (!shown) return null;
  const keys = parameters.map((entry) => entry.key);
  const controls =
    keys.length > BUTTON_PARAMETERS ? (
      <BarPick
        label="Parameter"
        value={shown.key}
        options={keys.map((value) => ({ value, label: value }))}
        onChange={setPicked}
      />
    ) : (
      <BarGroup>
        {keys.map((item) => (
          <ToggleButton
            key={item}
            size="small"
            appearance="subtle"
            checked={item === shown.key}
            onClick={() => setPicked(item)}
          >
            {item}
          </ToggleButton>
        ))}
      </BarGroup>
    );
  return (
    <ViewSection title="Runs by" controls={controls}>
      <div className={styles.chart}>
        <ResponsiveContainer>
          <VerticalStackedBarChart
            chartTitle={`Runs by ${shown.key}`}
            data={data}
            height={plot.frame.large}
            barWidth="auto"
            hideLegend
            hideLabels
          />
        </ResponsiveContainer>
      </div>
    </ViewSection>
  );
};

export const ExperimentOverview = ({
  facts,
  writeDeniedReason,
  onOpenRuns,
  onOpenRun,
  onResume,
  onOpenWorkflow,
  onRecordJob,
  onChanged,
}: ExperimentOverviewProps): JSX.Element => {
  const styles = useStyles();
  const names = useMemo(() => runTitles(facts.map((fact) => fact.run)), [facts]);
  const running = useMemo(() => facts.filter((fact) => fact.status === "running"), [facts]);
  const parameters = useMemo(
    () => (facts.length >= MANY_RUNS ? groupingParameters(facts) : []),
    [facts],
  );
  if (facts.length === 0)
    return <NoRuns onOpenWorkflow={onOpenWorkflow} onRecordJob={onRecordJob} />;

  const times = [
    { label: "Time left", seconds: timeLeft(facts), about: "≈ " },
    { label: "Compute time", seconds: computeSeconds(facts), about: "" },
    { label: "Median run", seconds: medianSeconds(facts), about: "" },
  ];
  const chart = parameters.length > 0 && <RunsBy parameters={parameters} />;
  const now = running.length > 0 && (
    <RunningNow
      running={running}
      nameOf={(fact) => names.get(fact.id) ?? fact.label}
      onOpenRun={(fact) => onOpenRun(fact.id)}
      onOpenAll={() => onOpenRuns("running")}
    />
  );
  return (
    <ViewScroll>
      <StatusBand
        counts={countsOf(facts.map((fact) => fact.status))}
        total={String(facts.length)}
        facts={times.flatMap(({ label, seconds, about }) =>
          seconds === null ? [] : [{ label, value: `${about}${formatDuration(seconds)}` }],
        )}
      />
      <AttentionSection
        facts={facts}
        writeDeniedReason={writeDeniedReason}
        onShow={onOpenRuns}
        onResume={onResume}
        onChanged={onChanged}
      />
      {chart && now ? (
        <div className={styles.split}>
          {chart}
          {now}
        </div>
      ) : (
        chart || now
      )}
    </ViewScroll>
  );
};
