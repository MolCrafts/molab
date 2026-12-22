import { ui } from "@/lib/ui-tokens";
/**
 * Project · Experiments (frame 213:6558): a filter and New experiment above
 * one hairline table, Experiment · Status · Runs · Last activity, in two
 * groups — With runs, then No runs — sorted by name within each. Status is a
 * glyph and count per present state; an experiment with no run says "No runs"
 * and when it was created.
 */

import {
  Button,
  Input,
  makeStyles,
  mergeClasses,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { AddRegular, BeakerRegular, SearchRegular } from "@fluentui/react-icons";
import { Fragment, type JSX, useMemo, useState } from "react";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { runPresentationStatus } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { countStatuses, RUN_STATUSES } from "@/app/status/vocabulary";
import type { ExperimentSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatRelative, parseInstant } from "@/lib/format";

const useStyles = makeStyles({
  page: workbenchLayout.entityTab,
  bar: { flexWrap: "wrap", display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM },
  filter: { width: ui.measure.field, maxWidth: "100%" },
  newButton: { marginInlineStart: "auto" },
  tableScroll: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", tableLayout: "auto" },
  th: { whiteSpace: "nowrap", color: tokens.colorNeutralForeground2 },
  group: {
    backgroundColor: tokens.colorNeutralBackground2,
    paddingInline: tokens.spacingHorizontalS,
    textAlign: "start",
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
  },
  groupCount: {
    marginInlineStart: tokens.spacingHorizontalS,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground3,
  },
  row: {
    cursor: "pointer",
    ":hover": { backgroundColor: tokens.colorNeutralBackground1Hover },
    "&:focus-visible": {
      outline: `${ui.marker.rule} solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: `calc(-1 * ${ui.marker.rule})`,
    },
  },
  td: { whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
  name: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM },
  icon: { flexShrink: 0, color: tokens.colorNeutralForeground2 },
  text: { display: "grid", minWidth: 0 },
  title: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  description: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  counts: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalM },
  count: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  noRuns: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  numericHeader: { justifyContent: "flex-end" },
  right: { textAlign: "end" },
  quiet: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground2 },
  note: {
    margin: 0,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
});

export interface ProjectExperimentsProps {
  experiments: readonly ExperimentSummary[];
  rows: readonly WorkspaceRunRow[];
  /** The run inventory has not answered yet. */
  loading: boolean;
  writeDeniedReason?: string | null;
  onOpenExperiment: (experimentId: string) => void;
  onNewExperiment: () => void;
  now?: number;
}

interface ExperimentRow {
  experiment: ExperimentSummary;
  runCount: number;
  byStatus: { status: (typeof RUN_STATUSES)[number]; count: number }[];
  lastActivity: number | null;
}

const latestOf = (rows: readonly WorkspaceRunRow[]): number | null => {
  let latest: number | null = null;
  for (const run of rows)
    for (const execution of run.executions)
      for (const value of [execution.finishedAt, execution.startedAt, execution.lastActivityAt]) {
        const at = parseInstant(value);
        if (at !== null && (latest === null || at > latest)) latest = at;
      }
  return latest;
};

export const ProjectExperiments = ({
  experiments,
  rows,
  loading,
  writeDeniedReason,
  onOpenExperiment,
  onNewExperiment,
  now = Date.now(),
}: ProjectExperimentsProps): JSX.Element => {
  const styles = useStyles();
  const [query, setQuery] = useState("");
  const [descending, setDescending] = useState(false);

  const table = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const items: ExperimentRow[] = experiments
      .filter(
        (experiment) =>
          !needle ||
          experiment.name.toLowerCase().includes(needle) ||
          experiment.summary.toLowerCase().includes(needle),
      )
      .map((experiment) => {
        const own = rows.filter((run) => run.experimentId === experiment.id);
        const counts = countStatuses(own.map(runPresentationStatus));
        return {
          experiment,
          runCount: own.length,
          byStatus: RUN_STATUSES.map((status) => ({ status, count: counts[status] })).filter(
            (item) => item.count > 0,
          ),
          lastActivity: latestOf(own),
        };
      })
      .sort(
        (left, right) =>
          (descending ? -1 : 1) * left.experiment.name.localeCompare(right.experiment.name),
      );
    return [
      { key: "with", title: "With runs", items: items.filter((item) => item.runCount > 0) },
      { key: "none", title: "No runs", items: items.filter((item) => item.runCount === 0) },
    ].filter((group) => group.items.length > 0);
  }, [experiments, rows, query, descending]);

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <Input
          className={styles.filter}
          contentBefore={<SearchRegular aria-hidden />}
          type="search"
          appearance="underline"
          placeholder="Filter experiments"
          aria-label="Filter experiments"
          value={query}
          onChange={(_, data) => setQuery(data.value)}
        />
        <Button
          className={styles.newButton}
          icon={<AddRegular />}
          disabled={Boolean(writeDeniedReason)}
          title={writeDeniedReason ?? undefined}
          onClick={onNewExperiment}
        >
          New experiment
        </Button>
      </div>
      <div className={styles.tableScroll}>
        <Table className={styles.table} aria-label="Experiments">
          <TableHeader>
            <TableRow>
              <TableHeaderCell
                className={styles.th}
                sortable
                sortDirection={descending ? "descending" : "ascending"}
                scope="col"
                onClick={() => setDescending((value) => !value)}
              >
                Experiment
              </TableHeaderCell>
              <TableHeaderCell className={styles.th} scope="col">
                Status
              </TableHeaderCell>
              <TableHeaderCell
                className={styles.th}
                button={{ className: styles.numericHeader }}
                scope="col"
              >
                Runs
              </TableHeaderCell>
              <TableHeaderCell
                className={styles.th}
                button={{ className: styles.numericHeader }}
                scope="col"
              >
                Last activity
              </TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.map((group) => (
              <Fragment key={group.key}>
                <TableRow>
                  <TableHeaderCell className={styles.group} colSpan={4} scope="rowgroup">
                    {group.title}
                    <span className={styles.groupCount}>{group.items.length}</span>
                  </TableHeaderCell>
                </TableRow>
                {group.items.map(({ experiment, runCount, byStatus, lastActivity }) => (
                  <TableRow
                    key={experiment.id}
                    className={styles.row}
                    tabIndex={0}
                    aria-label={`Experiment ${experiment.name}`}
                    onClick={() => onOpenExperiment(experiment.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onOpenExperiment(experiment.id);
                      }
                    }}
                  >
                    <TableCell className={styles.td}>
                      <span className={styles.name}>
                        <BeakerRegular aria-hidden className={styles.icon} />
                        <span className={styles.text}>
                          <span className={styles.title}>{experiment.name}</span>
                          {experiment.summary && (
                            <span className={styles.description} title={experiment.summary}>
                              {experiment.summary}
                            </span>
                          )}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className={styles.td}>
                      {runCount === 0 ? (
                        <span className={styles.noRuns}>
                          <StatusIcon status="none" />
                          No runs
                        </span>
                      ) : (
                        <span className={styles.counts}>
                          {byStatus.map(({ status, count }) => (
                            <span key={status} className={styles.count}>
                              <StatusIcon status={status} />
                              {count}
                            </span>
                          ))}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className={mergeClasses(styles.td, styles.right)}>
                      {runCount === 0 ? "" : loading ? "" : runCount}
                    </TableCell>
                    <TableCell className={mergeClasses(styles.td, styles.right, styles.quiet)}>
                      {runCount > 0
                        ? formatRelative(lastActivity, now)
                        : experiment.updatedAt
                          ? `created ${formatRelative(experiment.updatedAt, now)}`
                          : ""}
                    </TableCell>
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className={styles.note}>Sorted by name within each group.</p>
    </div>
  );
};
