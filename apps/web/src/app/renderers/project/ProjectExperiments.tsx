/**
 * A project's Experiments view: the shared Explore template with one item per
 * experiment. The panel filters and ticks experiments; the plots draw exactly
 * the ticked ones, from the run inventory.
 */

import { type JSX, type ReactNode, useMemo, useState } from "react";
import {
  ActivityChart,
  CountBars,
  type ExploreState,
  ExploreTemplate,
  emptyExploreState,
  MixChart,
  TemplateCard,
} from "@/app/components/entity";
import { DurationsBy, EmptyLine } from "@/app/dashboard/dashboardWidgets";
import {
  activityOf,
  type ExperimentExploreItem,
  experimentSwatch,
  exploreFacetsOf,
  exploreItemsOf,
  projectFactsOf,
  wallBarsOf,
} from "@/app/renderers/project/projectModel";
import { outcomeByGroup, type ScopeRun } from "@/app/renderers/scopeStory";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary } from "@/app/types";

const NOUN = ["experiment", "experiments"] as const;
const RUN_WORDING = { unit: ["run", "runs"] } as const;

export interface ProjectExperimentsProps {
  experiments: readonly ExperimentSummary[];
  runs: readonly ScopeRun[];
  rows: readonly WorkspaceRunRow[];
  /** The run inventory has not answered yet: the plots wait, the list is already true. */
  loading: boolean;
  onOpenExperiment: (experimentId: string) => void;
  onPreviewExperiment: (experimentId: string) => void;
}

const Plots = ({
  plotted,
  experiments,
  runs,
  rows,
  loading,
  onPreviewExperiment,
}: Omit<ProjectExperimentsProps, "onOpenExperiment"> & {
  plotted: readonly ExperimentExploreItem[];
}): JSX.Element => {
  const ids = useMemo(() => new Set(plotted.map((item) => item.id)), [plotted]);
  const shownExperiments = useMemo(
    () => experiments.filter((experiment) => ids.has(experiment.id)),
    [experiments, ids],
  );
  const shownRows = useMemo(() => rows.filter((run) => ids.has(run.experimentId)), [rows, ids]);
  const groups = useMemo(
    () =>
      outcomeByGroup(
        runs.filter((run) => ids.has(run.groupId)),
        shownExperiments.map((experiment) => ({ id: experiment.id, name: experiment.name })),
      ),
    [runs, ids, shownExperiments],
  );
  const wall = useMemo(
    () => wallBarsOf(projectFactsOf(shownExperiments, shownRows).experiments),
    [shownExperiments, shownRows],
  );
  const activity = useMemo(() => activityOf(shownRows), [shownRows]);
  const or = (ready: boolean, body: ReactNode, none: string): ReactNode =>
    loading ? <EmptyLine>Loading runs…</EmptyLine> : ready ? body : <EmptyLine>{none}</EmptyLine>;

  return (
    <>
      <TemplateCard title="Runs by status" readout="latest attempt of each run">
        {or(
          groups.length > 0,
          <MixChart
            groups={groups}
            label="Runs per experiment, by latest status"
            onPick={onPreviewExperiment}
            wording={RUN_WORDING}
          />,
          "No runs in these experiments.",
        )}
      </TemplateCard>
      <TemplateCard title="Wall time" readout="finished runs, summed">
        {or(
          wall.length > 0,
          <CountBars bars={wall} label="Wall time per experiment" onPick={onPreviewExperiment} />,
          "No finished runs yet.",
        )}
      </TemplateCard>
      <TemplateCard title="Run duration" readout="each finished run">
        {loading ? (
          <EmptyLine>Loading runs…</EmptyLine>
        ) : (
          <DurationsBy rows={shownRows} groupBy="experiment" />
        )}
      </TemplateCard>
      <TemplateCard title="Finished over time" readout="attempts started and finished">
        {or(
          activity !== null,
          activity ? <ActivityChart buckets={activity.buckets} window={activity.window} /> : null,
          "No attempt has started yet.",
        )}
      </TemplateCard>
    </>
  );
};

export const ProjectExperiments = ({
  experiments,
  runs,
  rows,
  loading,
  onOpenExperiment,
  onPreviewExperiment,
}: ProjectExperimentsProps): JSX.Element => {
  const [state, setState] = useState<ExploreState>(emptyExploreState);
  const items = useMemo(
    () => exploreItemsOf(projectFactsOf(experiments, rows)),
    [experiments, rows],
  );
  const facets = useMemo(() => exploreFacetsOf(items), [items]);

  return (
    <ExploreTemplate
      noun={NOUN}
      items={items}
      facets={facets}
      state={state}
      onStateChange={setState}
      groupLabel="status"
      valueLabel="runs"
      renderValue={(item) => item.runCount}
      swatchOf={(item) => experimentSwatch(item.status)}
      onOpen={(item) => onOpenExperiment(item.id)}
    >
      {(plotted) => (
        <Plots
          plotted={plotted}
          experiments={experiments}
          runs={runs}
          rows={rows}
          loading={loading}
          onPreviewExperiment={onPreviewExperiment}
        />
      )}
    </ExploreTemplate>
  );
};
