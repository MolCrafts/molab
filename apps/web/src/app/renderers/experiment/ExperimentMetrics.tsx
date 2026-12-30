/**
 * Experiment · Metrics: one line per run in every chart, coloured by a
 * parameter; single values are drawn against the parameter the runs sweep.
 *
 * Compare is a mode of this tab: with `?compare=` it shows only those runs,
 * each in its own colour and named in a dismissible tag.
 */

import { Button, makeStyles, Tag, TagGroup, tokens } from "@fluentui/react-components";
import { DataLineRegular, NumberSymbolRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { EmptyState } from "@/app/components/entity";
import {
  BarPick,
  Muted,
  View,
  ViewBar,
  ViewScroll,
  ViewSection,
} from "@/app/components/entity/view";
import {
  compareLabel,
  comparePrefix,
  defaultColorBy,
  defaultKind,
  experimentGroups,
  RESULTS,
  sharedSteps,
} from "@/app/renderers/experiment/experimentMetricsModel";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { MAX_SERIES_RUNS, useRunSeries } from "@/app/renderers/experiment/useRunSeries";
import { ChartSettings, ColorKey, FindMetrics, RunFilter } from "@/app/renderers/metrics/MetricBar";
import { type MetricSection, MetricSections } from "@/app/renderers/metrics/MetricSections";
import {
  BY_RUN,
  colorGroups,
  narrowRuns,
  type RunNarrowing,
  resultAxis,
  spreadAcrossGroups,
  varyingParameters,
} from "@/app/renderers/metrics/runParameters";
import { usePinnedMetrics } from "@/app/renderers/metrics/usePinnedMetrics";
import type { RunSummary } from "@/app/types";
import { SwitchField } from "@/components/run/SettingFields";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { useUiTheme } from "@/lib/ui-theme";
import { LineFields, YAxisField } from "@/plugins/molplot/MolplotStyle";
import { DEFAULT_STYLE, type MolplotStyle } from "@/plugins/molplot/panel-data";

const useStyles = makeStyles({
  comparing: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalM },
  tags: { flexWrap: "wrap", rowGap: tokens.spacingVerticalXS },
  grow: { flexGrow: 1 },
});

export interface ExperimentMetricsProps {
  /** Why this user may not write; null when they may. */
  writeDeniedReason: string | null;
  /** The experiment's project, whose pins its charts show. */
  projectId: string;
  /** Every run of the experiment, as the Runs tab lists them. */
  runs: readonly RunSummary[];
  facts: readonly RunFacts[];
  /** The compared run ids (`?compare=`); empty for the plain view. */
  compared: readonly string[];
  onCompareChange: (runIds: readonly string[]) => void;
}

const Comparing = ({
  facts,
  onChange,
}: {
  facts: readonly RunFacts[];
  onChange: (runIds: readonly string[]) => void;
}): JSX.Element => {
  const styles = useStyles();
  const prefix = comparePrefix(facts);
  return (
    <ViewSection
      title={`Comparing ${facts.length} ${facts.length === 1 ? "run" : "runs"}`}
      controls={
        <>
          <span className={styles.grow} />
          <Button size="small" appearance="subtle" onClick={() => onChange([])}>
            Show all runs
          </Button>
        </>
      }
    >
      <TagGroup
        size="small"
        aria-label="Compared runs"
        className={styles.tags}
        onDismiss={(_, data) =>
          onChange(facts.map((fact) => fact.id).filter((id) => id !== data.value))
        }
      >
        {facts.map((fact) => {
          const { label, jobId } = compareLabel(fact, prefix);
          const name = [label, jobId].filter(Boolean).join(" ");
          return (
            <Tag
              key={fact.id}
              value={fact.id}
              dismissible
              dismissIcon={{ "aria-label": `Remove ${name}` }}
              icon={<StatusIcon status={fact.status} />}
            >
              {name}
            </Tag>
          );
        })}
      </TagGroup>
    </ViewSection>
  );
};

const shownParameters = (facts: readonly RunFacts[]) =>
  facts.map((fact) => ({ id: fact.id, parameters: fact.run.parameters, fact }));

export const ExperimentMetrics = ({
  writeDeniedReason,
  projectId,
  runs,
  facts,
  compared,
  onCompareChange,
}: ExperimentMetricsProps): JSX.Element => {
  const mode = useUiTheme();
  const pins = usePinnedMetrics(projectId, writeDeniedReason);
  const comparing = compared.length > 0;
  const [find, setFind] = useState("");
  const [style, setStyle] = useState<MolplotStyle>({ ...DEFAULT_STYLE, raw: false });
  const patch = (change: Partial<MolplotStyle>): void =>
    setStyle((current) => ({ ...current, ...change }));
  const [sharedX, setSharedX] = useState(false);

  // Runs of different kinds log different metrics: start with the commonest kind.
  const firstNarrowing = useMemo((): RunNarrowing | null => {
    const kind = defaultKind(facts);
    return kind ? { parameter: "kind", values: [kind] } : null;
  }, [facts]);
  const [chosen, setChosen] = useState<RunNarrowing | null | undefined>(undefined);
  const narrowing = chosen === undefined ? firstNarrowing : chosen;
  const every = useMemo(() => shownParameters(facts), [facts]);
  const shown = useMemo(
    () =>
      comparing ? every.filter((item) => compared.includes(item.id)) : narrowRuns(every, narrowing),
    [comparing, compared, every, narrowing],
  );
  const shownFacts = useMemo(() => shown.map((item) => item.fact), [shown]);

  const [colorChoice, setColorChoice] = useState<string | null>(null);
  const colorOptions = useMemo(() => [...varyingParameters(shown), BY_RUN], [shown]);
  const colorBy = comparing
    ? BY_RUN
    : colorChoice && colorOptions.includes(colorChoice)
      ? colorChoice
      : defaultColorBy(shownFacts);
  const prefix = comparePrefix(shownFacts);
  const colors = useMemo(() => {
    const labels = new Map(
      shownFacts.map((fact) => {
        const { label, jobId } = compareLabel(fact, prefix);
        return [fact.id, [label, jobId].filter(Boolean).join(" ")];
      }),
    );
    return colorGroups(shown, colorBy, mode).map((group) =>
      colorBy === BY_RUN ? { ...group, label: labels.get(group.value) ?? group.label } : group,
    );
  }, [shown, shownFacts, prefix, colorBy, mode]);
  // Past the read limit, every colour group keeps some of its runs.
  const drawn = useMemo(() => spreadAcrossGroups(colors, MAX_SERIES_RUNS), [colors]);
  const sources = useMemo(() => {
    const runById = new Map(runs.map((run) => [run.id, run]));
    const factById = new Map(shownFacts.map((fact) => [fact.id, fact]));
    return drawn.flatMap((id) => {
      const run = runById.get(id);
      const fact = factById.get(id);
      return run && fact ? [{ run, label: fact.label, color: "" }] : [];
    });
  }, [drawn, shownFacts, runs]);
  const read = useRunSeries(sources, true);

  const groups = useMemo((): MetricSection[] => {
    const parameters = new Map(shown.map((item) => [item.id, item.parameters]));
    const built = experimentGroups(read.runs, {
      colors,
      colorBy,
      x: resultAxis(shown, colorBy),
      parametersOf: (id) => parameters.get(id),
      comparing,
    });
    const steps = sharedX ? sharedSteps(built) : undefined;
    return built.map((group) => ({
      ...group,
      icon: group.id === RESULTS ? <NumberSymbolRegular /> : <DataLineRegular />,
      charts: group.charts.map((chart) =>
        steps && !chart.panel.x ? { ...chart, axes: { x: steps } } : chart,
      ),
    }));
  }, [read.runs, shown, colors, colorBy, comparing, sharedX]);

  const unread = read.failed + read.unreadable;
  const notes = [
    !comparing && narrowing ? `${shown.length} of ${facts.length} runs` : null,
    shown.length > drawn.length ? `${drawn.length} of ${shown.length} runs drawn` : null,
    unread > 0 ? `${unread} ${unread === 1 ? "run" : "runs"} could not be read in full` : null,
    pins.error,
  ].filter(Boolean);
  const ordered =
    colorBy !== BY_RUN &&
    shown.every((item) => ["number", "undefined"].includes(typeof item.parameters?.[colorBy]));

  const body =
    shown.length === 0 ? (
      <ViewSection title={comparing ? "None of these runs is in this experiment" : "No runs"}>
        {null}
      </ViewSection>
    ) : groups.length === 0 && read.pending > 0 ? (
      <WorkbenchOperationState kind="loading" density="compact" title="Reading metrics…" />
    ) : groups.length === 0 ? (
      <ViewSection title="Metrics">
        <EmptyState density="inline" title="These runs recorded no metrics." />
      </ViewSection>
    ) : (
      <MetricSections groups={groups} find={find} style={style} pins={pins} />
    );

  return (
    <View>
      <ViewBar
        label="Metrics view"
        end={
          <>
            {comparing ? null : (
              <RunFilter runs={every} narrowing={narrowing} onChange={setChosen} />
            )}
            <ChartSettings>
              <LineFields style={style} onChange={patch} />
              <YAxisField style={style} onChange={patch} />
              <SwitchField label="Shared x" checked={sharedX} onChange={setSharedX} />
            </ChartSettings>
          </>
        }
      >
        <FindMetrics value={find} onChange={setFind} />
        {comparing ? null : (
          <BarPick
            label="Color"
            value={colorBy}
            options={colorOptions.map((option) => ({ value: option, label: option }))}
            onChange={setColorChoice}
          />
        )}
        <ColorKey groups={colors} ordered={ordered} />
        {notes.length > 0 ? <Muted>{notes.join(" · ")}</Muted> : null}
      </ViewBar>
      <ViewScroll>
        {comparing ? <Comparing facts={shownFacts} onChange={onCompareChange} /> : null}
        {body}
      </ViewScroll>
    </View>
  );
};
