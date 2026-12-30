/**
 * The workspace Overview: every run as one whole (donut, counts, times), what
 * needs a person, what is running now, then one row per project and, when runs
 * went to several places, one per target.
 */

import { Button, Link, makeStyles, tokens } from "@fluentui/react-components";
import { CubeMultipleRegular } from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { DataTable, type DataTableColumn, EmptyState } from "@/app/components/entity";
import {
  countsOf,
  Muted,
  StatusBand,
  StatusCounts,
  ViewScroll,
  ViewSection,
} from "@/app/components/entity/view";
import { projectPath, runPath } from "@/app/entities/paths";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { AttentionSection } from "@/app/renderers/overview/AttentionSection";
import { RunningNow } from "@/app/renderers/overview/RunningNow";
import { computeSeconds, medianSeconds, timeLeft } from "@/app/renderers/overview/scopeOverview";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { workspaceFacts } from "@/app/runs/workspaceFacts";
import type { ProjectSummary } from "@/app/types";
import { RelativeTime } from "@/components/RelativeTime";
import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { type ProjectRow, projectRows, type TargetRow, targetRows } from "./workspaceOverviewModel";

const useStyles = makeStyles({
  // The cells' own padding, taken back so the text sits on the section inset.
  table: { marginInline: `calc(-1 * ${tokens.spacingHorizontalS})` },
  name: {
    display: "inline-flex",
    verticalAlign: "middle",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    whiteSpace: "nowrap",
  },
  icon: { fontSize: ui.glyph.regular, color: tokens.colorNeutralForeground3 },
});

const RunCounts = ({ counts }: Pick<ProjectRow, "counts">): JSX.Element =>
  counts.length > 0 ? <StatusCounts counts={counts} /> : <Muted>No runs yet</Muted>;

const useProjectColumns = (onOpen: (projectId: string) => void): DataTableColumn<ProjectRow>[] => {
  const styles = useStyles();
  return [
    {
      key: "project",
      header: "Project",
      cell: ({ project }) => (
        <span className={styles.name}>
          <CubeMultipleRegular aria-hidden className={styles.icon} />
          <Link
            as="button"
            appearance="subtle"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(project.id);
            }}
          >
            {project.name}
          </Link>
        </span>
      ),
    },
    {
      key: "experiments",
      header: "Experiments",
      align: "right",
      cell: ({ experiments }) => (experiments > 0 ? experiments : ""),
    },
    {
      key: "ended",
      header: "Ended",
      align: "right",
      cell: ({ ended, runs }) => (runs > 0 ? `${ended} of ${runs}` : ""),
    },
    { key: "runs", header: "Runs", cell: RunCounts },
    {
      key: "time",
      header: "Compute time",
      align: "right",
      cell: ({ computeSeconds: spent }) => formatDuration(spent),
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
};

const TARGET_COLUMNS: DataTableColumn<TargetRow>[] = [
  { key: "target", header: "Target", cell: ({ target }) => target },
  { key: "runs", header: "Runs", cell: RunCounts },
  {
    key: "time",
    header: "Compute time",
    align: "right",
    cell: ({ computeSeconds: spent }) => formatDuration(spent),
  },
];

export interface WorkspaceOverviewProps {
  rows: readonly WorkspaceRunRow[];
  projects: readonly ProjectSummary[];
  writeDeniedReason?: string | null;
  /** Open Runs narrowed by one facet of its URL. */
  onOpenRuns: (facet: "status" | "target", value: string) => void;
  onNewProject: () => void;
  onChanged: () => void;
}

export const WorkspaceOverview = ({
  rows,
  projects,
  writeDeniedReason,
  onOpenRuns,
  onNewProject,
  onChanged,
}: WorkspaceOverviewProps): JSX.Element => {
  const styles = useStyles();
  const navigate = useNavigate();
  const model = useMemo(() => {
    const now = Date.now();
    return {
      facts: workspaceFacts(rows, now),
      projects: projectRows(projects, rows, now),
      targets: targetRows(rows, now),
    };
  }, [rows, projects]);
  const openProject = (projectId: string): void => void navigate(projectPath(projectId));
  const columns = useProjectColumns(openProject);

  if (projects.length === 0)
    return (
      <EmptyState
        title="Create your first project"
        action={
          <Button disabled={Boolean(writeDeniedReason)} onClick={onNewProject}>
            New project
          </Button>
        }
      />
    );

  const { facts } = model;
  const rowOf = new Map(facts.map((fact, index) => [fact.id, rows[index]]));
  const experimentOf = (fact: RunFacts): string =>
    rowOf.get(fact.id)?.experimentName || fact.run.experimentId;
  const openRun = ({ run }: RunFacts, create?: "resume"): void =>
    void navigate(
      runPath(run.projectId, run.experimentId, run.id, undefined, create && { create }),
    );
  const times = [
    { label: "Time left", seconds: timeLeft(facts), about: "≈ " },
    { label: "Compute time", seconds: computeSeconds(facts), about: "" },
    { label: "Median run", seconds: medianSeconds(facts), about: "" },
  ];
  return (
    <ViewScroll>
      {facts.length > 0 && (
        <StatusBand
          counts={countsOf(facts.map((fact) => fact.status))}
          total={String(facts.length)}
          facts={times.flatMap(({ label, seconds, about }) =>
            seconds === null ? [] : [{ label, value: `${about}${formatDuration(seconds)}` }],
          )}
        />
      )}
      <AttentionSection
        facts={facts}
        where={(members) => [...new Set(members.map(experimentOf))].join(", ")}
        writeDeniedReason={writeDeniedReason}
        onShow={(status) => onOpenRuns("status", status)}
        onResume={(fact) => openRun(fact, "resume")}
        onChanged={onChanged}
      />
      <RunningNow
        running={facts.filter((fact) => fact.status === "running")}
        nameOf={(fact) => {
          const row = rowOf.get(fact.id);
          return row ? runLabel(row) : fact.label;
        }}
        whereOf={experimentOf}
        onOpenRun={(fact) => openRun(fact)}
        onOpenAll={() => onOpenRuns("status", "running")}
      />
      <ViewSection title="Projects">
        <div className={styles.table}>
          <DataTable
            columns={columns}
            data={model.projects}
            getRowKey={({ project }) => `${project.workspaceKey ?? ""}:${project.id}`}
            getRowLabel={({ project }) => `Open ${project.name}`}
            onRowActivate={({ project }) => openProject(project.id)}
            empty={null}
          />
        </div>
      </ViewSection>
      {model.targets.length > 1 && (
        <ViewSection title="Targets">
          <div className={styles.table}>
            <DataTable
              columns={TARGET_COLUMNS}
              data={model.targets}
              getRowKey={({ target }) => target}
              getRowLabel={({ target }) => `Show the runs on ${target}`}
              onRowActivate={({ target }) => onOpenRuns("target", target)}
              empty={null}
            />
          </div>
        </ViewSection>
      )}
    </ViewScroll>
  );
};
