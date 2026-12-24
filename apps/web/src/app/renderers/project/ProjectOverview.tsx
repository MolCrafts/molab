/**
 * Project · Overview: the project's runs as one whole (donut, counts, time and
 * milestones), what needs a person, then one row per experiment. A project
 * with no experiment says how to create one.
 */

import { Body1, Button, Link, makeStyles, Subtitle2, tokens } from "@fluentui/react-components";
import { AddRegular, BeakerRegular } from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { DataTable, type DataTableColumn } from "@/app/components/entity";
import {
  type BandFact,
  countsOf,
  Muted,
  StatusBand,
  StatusCounts,
  ViewScroll,
  ViewSection,
} from "@/app/components/entity/view";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { AttentionSection } from "@/app/renderers/overview/AttentionSection";
import {
  type AttentionStatus,
  computeSeconds,
  timeLeft,
} from "@/app/renderers/overview/scopeOverview";
import { Milestone } from "@/app/renderers/project/ProjectExperiments";
import {
  type ExperimentRow,
  experimentRows,
  variesText,
} from "@/app/renderers/project/projectExperimentsModel";
import {
  milestoneTally,
  type Tally,
  workItemTally,
} from "@/app/renderers/project/projectOverviewModel";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary } from "@/app/types";
import { CommandBlock } from "@/components/CommandBlock";
import { RelativeTime } from "@/components/RelativeTime";
import { WorkbenchOperationState } from "@/components/workbench";
import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  // The cells' own padding, taken back so the text sits on the section inset.
  table: { marginInline: `calc(-1 * ${tokens.spacingHorizontalS})` },
  varies: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  inline: {
    display: "inline-flex",
    verticalAlign: "middle",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    whiteSpace: "nowrap",
  },
  icon: { fontSize: ui.glyph.regular, color: tokens.colorNeutralForeground3 },
  empty: {
    display: "grid",
    justifyItems: "start",
    rowGap: tokens.spacingVerticalM,
    maxWidth: ui.measure.text,
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  emptyTitle: { margin: 0 },
  command: { justifySelf: "stretch" },
});

export interface ProjectOverviewProps {
  projectName: string;
  experiments: readonly ExperimentSummary[];
  /** The project's runs, from the run inventory. */
  runs: readonly WorkspaceRunRow[];
  /** The project's knowledge documents: milestones and checklists. */
  docs: readonly NoteSummary[];
  /** The run inventory has not answered yet. */
  loading: boolean;
  writeDeniedReason?: string | null;
  onOpenRuns: (status: AttentionStatus) => void;
  onResume: (fact: RunFacts) => void;
  onOpenExperiment: (experimentId: string) => void;
  onNewExperiment: () => void;
  onChanged: () => void;
}

const NoExperiments = ({
  projectName,
  writeDeniedReason,
  onNewExperiment,
}: Pick<
  ProjectOverviewProps,
  "projectName" | "writeDeniedReason" | "onNewExperiment"
>): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.empty}>
      <Subtitle2 as="h2" className={styles.emptyTitle}>
        No experiments yet
      </Subtitle2>
      <Body1>
        An experiment holds the runs of one workflow. Create one here, or from the command line.
      </Body1>
      <CommandBlock
        className={styles.command}
        command={`molab experiment create NAME -p ${projectName}`}
      />
      <Button
        icon={<AddRegular />}
        disabled={Boolean(writeDeniedReason)}
        title={writeDeniedReason ?? undefined}
        onClick={onNewExperiment}
      >
        New experiment
      </Button>
    </div>
  );
};

const tallyFact = (label: string, tally: Tally | null): BandFact[] =>
  tally ? [{ label, value: `${tally.done} of ${tally.total}` }] : [];

const useColumns = (
  rows: readonly ExperimentRow[],
  onOpenExperiment: (experimentId: string) => void,
): DataTableColumn<ExperimentRow>[] => {
  const styles = useStyles();
  const all: (DataTableColumn<ExperimentRow> | false)[] = [
    {
      key: "experiment",
      header: "Experiment",
      cell: ({ experiment }) => (
        <span className={styles.inline}>
          <BeakerRegular aria-hidden className={styles.icon} />
          <Link
            as="button"
            appearance="subtle"
            onClick={(event) => {
              event.stopPropagation();
              onOpenExperiment(experiment.id);
            }}
          >
            {experiment.name}
          </Link>
        </span>
      ),
    },
    rows.some((row) => row.varies.length > 0) && {
      key: "varies",
      header: "Varies",
      cell: ({ varies }) => <Muted className={styles.varies}>{variesText(varies)}</Muted>,
    },
    {
      key: "ended",
      header: "Ended",
      align: "right",
      cell: ({ ended, facts }) => (facts.length > 0 ? `${ended} of ${facts.length}` : ""),
    },
    {
      key: "runs",
      header: "Runs",
      cell: ({ counts }) =>
        counts.length > 0 ? <StatusCounts counts={counts} /> : <Muted>No runs yet</Muted>,
    },
    {
      key: "time",
      header: "Compute time",
      align: "right",
      cell: ({ computeSeconds: spent }) => formatDuration(spent),
    },
    rows.some((row) => row.milestone !== null) && {
      key: "milestone",
      header: "Milestone",
      cell: ({ milestone }) => milestone && <Milestone state={milestone} />,
    },
    {
      key: "last",
      header: "Last activity",
      align: "right",
      cell: ({ running, lastActivity }) =>
        running
          ? "now"
          : lastActivity !== null && <RelativeTime iso={new Date(lastActivity).toISOString()} />,
    },
  ];
  return all.filter((column) => column !== false);
};

export const ProjectOverview = ({
  projectName,
  experiments,
  runs,
  docs,
  loading,
  writeDeniedReason,
  onOpenRuns,
  onResume,
  onOpenExperiment,
  onNewExperiment,
  onChanged,
}: ProjectOverviewProps): JSX.Element => {
  const styles = useStyles();
  const rows = useMemo(
    () => experimentRows(experiments, runs, docs, Date.now()),
    [experiments, runs, docs],
  );
  const facts = useMemo(() => rows.flatMap((row) => row.facts), [rows]);
  const columns = useColumns(rows, onOpenExperiment);

  if (experiments.length === 0)
    return (
      <NoExperiments
        projectName={projectName}
        writeDeniedReason={writeDeniedReason}
        onNewExperiment={onNewExperiment}
      />
    );
  if (loading)
    return (
      <WorkbenchOperationState
        kind="loading"
        title="Loading runs…"
        skeletonRows={ui.skeleton.compact}
      />
    );

  const left = timeLeft(facts);
  const spent = computeSeconds(facts);
  const names = new Map(experiments.map((experiment) => [experiment.id, experiment.name]));
  const where = (members: readonly RunFacts[]): string =>
    [...new Set(members.map(({ run }) => names.get(run.experimentId) ?? run.experimentId))].join(
      ", ",
    );

  return (
    <ViewScroll>
      <StatusBand
        counts={countsOf(facts.map((fact) => fact.status))}
        total={String(facts.length)}
        facts={[
          ...(left !== null ? [{ label: "Time left", value: `≈ ${formatDuration(left)}` }] : []),
          ...(spent !== null ? [{ label: "Compute time", value: formatDuration(spent) }] : []),
          ...tallyFact("Milestones", milestoneTally(docs)),
          ...tallyFact("Work items", workItemTally(docs)),
        ]}
      />
      <AttentionSection
        facts={facts}
        where={where}
        writeDeniedReason={writeDeniedReason}
        onShow={onOpenRuns}
        onResume={onResume}
        onChanged={onChanged}
      />
      <ViewSection title="Experiments">
        <div className={styles.table}>
          <DataTable
            columns={columns}
            data={rows}
            getRowKey={(row) => row.experiment.id}
            getRowLabel={(row) => `Open ${row.experiment.name}`}
            onRowActivate={(row) => onOpenExperiment(row.experiment.id)}
            empty={null}
          />
        </div>
      </ViewSection>
    </ViewScroll>
  );
};
