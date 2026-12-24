/**
 * Project · Experiments: one row per experiment with what it varies, how its
 * runs ended, its compute time and milestone. A click shows the experiment in
 * a pane; its name opens it.
 */

import {
  Link,
  mergeClasses,
  SearchBox,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
} from "@fluentui/react-components";
import {
  BeakerRegular,
  CheckmarkCircleRegular,
  CircleRegular,
  DismissCircleRegular,
  type FluentIcon,
} from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { EmptyState } from "@/app/components/entity";
import { countsOf, Muted, StatusCounts, View, ViewBar } from "@/app/components/entity/view";
import { StatusToggles } from "@/app/renderers/experiment/StatusToggles";
import { useTableParts } from "@/app/renderers/experiment/TableParts";
import { ExperimentPane } from "@/app/renderers/project/ExperimentPane";
import {
  type ExperimentRow,
  experimentRows,
  type MilestoneState,
  variesText,
} from "@/app/renderers/project/projectExperimentsModel";
import { runPresentationStatus } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { ExperimentSummary, ExperimentView } from "@/app/types";
import { formatDuration, formatRelative } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";

export interface ProjectExperimentsProps {
  experiments: readonly ExperimentSummary[];
  rows: readonly WorkspaceRunRow[];
  /** The project's documents; those of an experiment and its runs show with it. */
  docs: readonly NoteSummary[];
  /** The run inventory has not answered yet. */
  loading: boolean;
  writeDeniedReason?: string | null;
  onOpenExperiment: (experimentId: string, view?: ExperimentView) => void;
  onNewRun: (experimentId: string) => void;
  onOpenRun: (run: WorkspaceRunRow) => void;
  onResumeRun: (run: WorkspaceRunRow) => void;
  onOpenDoc: (relPath: string) => void;
  now?: number;
}

const MILESTONE: Record<MilestoneState, { icon: FluentIcon; word: string }> = {
  met: { icon: CheckmarkCircleRegular, word: "Met" },
  missed: { icon: DismissCircleRegular, word: "Missed" },
  open: { icon: CircleRegular, word: "Open" },
};

export const Milestone = ({ state }: { state: MilestoneState }): JSX.Element => {
  const { icon: Icon, word } = MILESTONE[state];
  return (
    <span className={useTableParts().inline}>
      <Icon aria-hidden fontSize={ui.icon.regular} />
      {word}
    </span>
  );
};

type SortId = "name" | "activity" | "time";

const sorted = (rows: readonly ExperimentRow[], by: SortId, desc: boolean): ExperimentRow[] =>
  [...rows].sort((a, b) => {
    const order =
      by === "name"
        ? a.experiment.name.localeCompare(b.experiment.name, undefined, { numeric: true })
        : by === "activity"
          ? (a.lastActivity ?? 0) - (b.lastActivity ?? 0)
          : (a.computeSeconds ?? 0) - (b.computeSeconds ?? 0);
    return desc ? -order : order;
  });

export const ProjectExperiments = ({
  experiments,
  rows,
  docs,
  loading,
  writeDeniedReason,
  onOpenExperiment,
  onNewRun,
  onOpenRun,
  onResumeRun,
  onOpenDoc,
  now,
}: ProjectExperimentsProps): JSX.Element => {
  const parts = useTableParts();
  const [query, setQuery] = useState("");
  const [statuses, setStatuses] = useState<string[]>([]);
  const [sort, setSort] = useState<{ by: SortId; desc: boolean }>({ by: "name", desc: false });
  const [selected, setSelected] = useState<string | null>(null);

  const all = useMemo(
    () => experimentRows(experiments, rows, docs, now ?? Date.now()),
    [experiments, rows, docs, now],
  );
  const needle = query.trim().toLowerCase();
  const shown = sorted(
    all.filter(
      ({ experiment, counts }) =>
        (!needle || `${experiment.name} ${experiment.summary}`.toLowerCase().includes(needle)) &&
        (statuses.length === 0 || counts.some(({ status }) => statuses.includes(status))),
    ),
    sort.by,
    sort.desc,
  );
  const milestones = all.some((row) => row.milestone !== null);
  const open = all.find(({ experiment }) => experiment.id === selected);

  if (experiments.length === 0) return <EmptyState title="No experiments yet" density="compact" />;

  const sortable = (by: SortId, numeric: boolean) => ({
    sortable: true,
    sortDirection:
      sort.by === by ? (sort.desc ? ("descending" as const) : ("ascending" as const)) : undefined,
    button: numeric ? { className: parts.numberHead } : undefined,
    onClick: () => setSort({ by, desc: sort.by === by ? !sort.desc : numeric }),
  });

  const runsCell = (row: ExperimentRow): JSX.Element =>
    row.rows.length > 0 ? (
      <StatusCounts counts={row.counts} />
    ) : (
      <Muted>{loading ? "" : "No runs yet"}</Muted>
    );

  return (
    <View>
      <ViewBar label="Experiments">
        <SearchBox
          size="small"
          appearance="underline"
          placeholder="Filter experiments"
          aria-label="Filter experiments"
          value={query}
          onChange={(_, data) => setQuery(data.value)}
        />
        <Tooltip content="Show experiments with runs in these states" relationship="description">
          <span>
            <StatusToggles
              counts={countsOf(rows.map(runPresentationStatus))}
              picked={statuses}
              onChange={setStatuses}
            />
          </span>
        </Tooltip>
      </ViewBar>
      <div className={parts.scroll}>
        <Table size="small" className={parts.table} aria-label="Experiments">
          <TableHeader className={parts.header}>
            <TableRow>
              <TableHeaderCell className={parts.head} {...sortable("name", false)}>
                Experiment
              </TableHeaderCell>
              <TableHeaderCell className={parts.head}>Varies</TableHeaderCell>
              <TableHeaderCell className={parts.head} button={{ className: parts.numberHead }}>
                Ended
              </TableHeaderCell>
              <TableHeaderCell className={mergeClasses(parts.head, parts.afterNumber)}>
                Runs
              </TableHeaderCell>
              <TableHeaderCell className={parts.head} {...sortable("time", true)}>
                Compute time
              </TableHeaderCell>
              {milestones && (
                <TableHeaderCell className={mergeClasses(parts.head, parts.afterNumber)}>
                  Milestone
                </TableHeaderCell>
              )}
              <TableHeaderCell className={parts.head} {...sortable("activity", true)}>
                Last activity
              </TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row) => {
              const { id, name } = row.experiment;
              return (
                <TableRow
                  key={id}
                  aria-label={`Experiment ${name}`}
                  aria-selected={id === selected}
                  appearance={id === selected ? "brand" : "none"}
                  className={parts.row}
                  tabIndex={0}
                  onClick={() => setSelected(id)}
                  onDoubleClick={() => onOpenExperiment(id)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === "Enter") onOpenExperiment(id);
                    if (event.key === " ") {
                      event.preventDefault();
                      setSelected(id);
                    }
                  }}
                >
                  <TableCell className={parts.cell}>
                    <span className={parts.inline}>
                      <BeakerRegular aria-hidden fontSize={ui.icon.regular} />
                      <Link
                        as="button"
                        appearance="subtle"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenExperiment(id);
                        }}
                      >
                        {name}
                      </Link>
                    </span>
                  </TableCell>
                  <TableCell className={parts.cell}>
                    <Muted className={parts.phrase}>{variesText(row.varies)}</Muted>
                  </TableCell>
                  <TableCell className={parts.number}>
                    {row.rows.length > 0 && `${row.ended} of ${row.rows.length}`}
                  </TableCell>
                  <TableCell className={mergeClasses(parts.cell, parts.afterNumber)}>
                    {runsCell(row)}
                  </TableCell>
                  <TableCell className={parts.number}>
                    {formatDuration(row.computeSeconds)}
                  </TableCell>
                  {milestones && (
                    <TableCell className={mergeClasses(parts.cell, parts.afterNumber)}>
                      {row.milestone && <Milestone state={row.milestone} />}
                    </TableCell>
                  )}
                  <TableCell className={parts.number}>
                    {row.running ? "now" : formatRelative(row.lastActivity, now)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {shown.length === 0 && (
          <EmptyState title="No experiment matches these filters" density="compact" />
        )}
      </div>
      {open && (
        <ExperimentPane
          key={open.experiment.id}
          row={open}
          writeDeniedReason={writeDeniedReason}
          onOpen={() => onOpenExperiment(open.experiment.id)}
          onOpenWorkflow={() => onOpenExperiment(open.experiment.id, "workflow")}
          onNewRun={() => onNewRun(open.experiment.id)}
          onOpenRun={onOpenRun}
          onResumeRun={onResumeRun}
          onOpenDoc={onOpenDoc}
          onClose={() => setSelected(null)}
        />
      )}
    </View>
  );
};
