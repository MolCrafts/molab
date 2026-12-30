/**
 * Project · Metrics: where the runs of every experiment ended, one equal chart
 * per experiment and metric, each against the parameter that experiment
 * sweeps; repeats show as mean ± sd. Chart settings opens the readers ingest
 * uses.
 */

import { Button, Switch } from "@fluentui/react-components";
import { BeakerRegular, NumberSymbolRegular } from "@fluentui/react-icons";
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
import { ChartSettings, FindMetrics, RunFilter } from "@/app/renderers/metrics/MetricBar";
import { type MetricSection, MetricSections } from "@/app/renderers/metrics/MetricSections";
import { narrowRuns, type RunNarrowing } from "@/app/renderers/metrics/runParameters";
import { usePinnedMetrics } from "@/app/renderers/metrics/usePinnedMetrics";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { useUiTheme } from "@/lib/ui-theme";
import { YAxisField } from "@/plugins/molplot/MolplotStyle";
import { DEFAULT_STYLE, type MolplotStyle } from "@/plugins/molplot/panel-data";
import {
  metricsRunsOf,
  type ProjectGrouping,
  projectGroups,
  shareAmongExperiments,
} from "./projectMetricsModel";
import { ReadersPanel } from "./ReadersPanel";
import { useRunsSeries } from "./useProjectMetrics";

/** Runs read at once: each costs a listing and a download per metric file. */
const MAX_PROJECT_RUNS = 60;

const GROUPINGS: readonly { value: ProjectGrouping; label: string }[] = [
  { value: "metric", label: "Metric" },
  { value: "experiment", label: "Experiment" },
];

export interface ProjectMetricsProps {
  projectId: string;
  projectName: string;
  rows: readonly WorkspaceRunRow[];
  loading: boolean;
  /** Why this user may not write; null when they may. */
  writeDeniedReason: string | null;
}

export const ProjectMetrics = ({
  projectId,
  projectName,
  rows,
  loading,
  writeDeniedReason,
}: ProjectMetricsProps): JSX.Element => {
  const mode = useUiTheme();
  const pins = usePinnedMetrics(projectId, writeDeniedReason);
  const [find, setFind] = useState("");
  const [by, setBy] = useState<ProjectGrouping>("metric");
  const [sharedY, setSharedY] = useState(false);
  const [narrowing, setNarrowing] = useState<RunNarrowing | null>(null);
  const [style, setStyle] = useState<MolplotStyle>(DEFAULT_STYLE);
  const [readersOpen, setReadersOpen] = useState(false);

  const runs = useMemo(() => metricsRunsOf(rows), [rows]);
  const shown = useMemo(() => narrowRuns(runs, narrowing), [runs, narrowing]);
  const drawn = useMemo(() => shareAmongExperiments(shown, MAX_PROJECT_RUNS), [shown]);
  const { byRun, pending, failed } = useRunsSeries(drawn);
  const groups = useMemo(
    (): MetricSection[] =>
      projectGroups(drawn, byRun, { by, sharedY, mode }).map((group) => ({
        ...group,
        icon: by === "metric" ? <NumberSymbolRegular /> : <BeakerRegular />,
      })),
    [drawn, byRun, by, sharedY, mode],
  );
  const notes = [
    narrowing ? `${shown.length} of ${runs.length} runs` : null,
    shown.length > drawn.length ? `${drawn.length} of ${shown.length} runs drawn` : null,
    failed.size > 0
      ? `${failed.size} ${failed.size === 1 ? "run" : "runs"} could not be read in full`
      : null,
    pins.error,
  ].filter(Boolean);

  return (
    <View>
      <ViewBar
        label="Metrics view"
        end={
          <>
            <Switch
              label="Shared y"
              checked={sharedY}
              onChange={(_, data) => setSharedY(data.checked)}
            />
            <RunFilter runs={runs} narrowing={narrowing} onChange={setNarrowing} />
            <ChartSettings>
              <YAxisField
                style={style}
                onChange={(patch) => setStyle((current) => ({ ...current, ...patch }))}
              />
              <Button size="small" onClick={() => setReadersOpen(true)}>
                Readers…
              </Button>
            </ChartSettings>
          </>
        }
      >
        <FindMetrics value={find} onChange={setFind} />
        <BarPick label="Group by" value={by} options={GROUPINGS} onChange={setBy} />
        {notes.length > 0 ? <Muted>{notes.join(" · ")}</Muted> : null}
      </ViewBar>
      <ViewScroll>
        {groups.length > 0 ? (
          <MetricSections groups={groups} find={find} style={style} pins={pins} />
        ) : loading || pending.size > 0 ? (
          <WorkbenchOperationState kind="loading" density="compact" title="Reading metrics…" />
        ) : (
          <ViewSection title="No metrics">
            <EmptyState
              density="inline"
              title={
                runs.length === 0
                  ? "Charts appear once runs record metrics."
                  : "These runs recorded no metrics."
              }
            />
          </ViewSection>
        )}
      </ViewScroll>
      <ReadersPanel
        projectId={projectId}
        projectName={projectName}
        open={readersOpen}
        onOpenChange={setReadersOpen}
        writeDeniedReason={writeDeniedReason}
      />
    </View>
  );
};
