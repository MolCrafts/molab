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
  shorthands,
  tokens,
} from "@fluentui/react-components";
import {
  AddRegular,
  ArrowDownRegular,
  ArrowUpRegular,
  BeakerRegular,
  SearchRegular,
} from "@fluentui/react-icons";
import { Fragment, type JSX, useMemo, useState } from "react";
import { runPresentationStatus } from "@/app/runs/projections";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { countStatuses, RUN_STATUSES } from "@/app/status/vocabulary";
import type { ExperimentSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatRelative, parseInstant } from "@/lib/format";

const useStyles = makeStyles({
  page: {
    display: "grid",
    alignContent: "start",
    rowGap: tokens.spacingVerticalL,
    minWidth: 0,
    maxWidth: "70rem",
    paddingBlock: tokens.spacingVerticalXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  bar: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM },
  filter: { width: "18.75rem", maxWidth: "100%" },
  newButton: { marginInlineStart: "auto" },
  table: { width: "100%", borderCollapse: "collapse", tableLayout: "auto" },
  th: {
    height: "28px",
    paddingInline: tokens.spacingHorizontalS,
    textAlign: "start",
    fontWeight: tokens.fontWeightRegular,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderTop(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    whiteSpace: "nowrap",
  },
  sort: {
    appearance: "none",
    border: "none",
    background: "none",
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    padding: 0,
    paddingInlineStart: "28px",
    color: "inherit",
    font: "inherit",
    cursor: "pointer",
    "&:focus-visible": { outline: `2px solid ${tokens.colorStrokeFocus2}` },
  },
  group: {
    height: "34px",
    paddingInline: tokens.spacingHorizontalS,
    textAlign: "start",
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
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
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: "-2px",
    },
  },
  td: {
    height: "48px",
    paddingInline: tokens.spacingHorizontalS,
    verticalAlign: "middle",
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    fontVariantNumeric: "tabular-nums",
  },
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

  const SortIcon = descending ? ArrowUpRegular : ArrowDownRegular;

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <Input
          className={styles.filter}
          contentBefore={<SearchRegular aria-hidden />}
          type="search"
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
      <table className={styles.table} aria-label="Experiments">
        <thead>
          <tr>
            <th
              className={styles.th}
              aria-sort={descending ? "descending" : "ascending"}
              scope="col"
            >
              <button
                type="button"
                className={styles.sort}
                onClick={() => setDescending((value) => !value)}
              >
                Experiment
                <SortIcon aria-hidden />
              </button>
            </th>
            <th className={styles.th} scope="col">
              Status
            </th>
            <th className={mergeClasses(styles.th, styles.right)} scope="col">
              Runs
            </th>
            <th className={mergeClasses(styles.th, styles.right)} scope="col">
              Last activity
            </th>
          </tr>
        </thead>
        <tbody>
          {table.map((group) => (
            <Fragment key={group.key}>
              <tr>
                <th className={styles.group} colSpan={4} scope="rowgroup">
                  {group.title}
                  <span className={styles.groupCount}>{group.items.length}</span>
                </th>
              </tr>
              {group.items.map(({ experiment, runCount, byStatus, lastActivity }) => (
                <tr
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
                  <td className={styles.td}>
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
                  </td>
                  <td className={styles.td}>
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
                  </td>
                  <td className={mergeClasses(styles.td, styles.right)}>
                    {runCount === 0 ? "" : loading ? "" : runCount}
                  </td>
                  <td className={mergeClasses(styles.td, styles.right, styles.quiet)}>
                    {runCount > 0
                      ? formatRelative(lastActivity, now)
                      : experiment.updatedAt
                        ? `created ${formatRelative(experiment.updatedAt, now)}`
                        : ""}
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      <p className={styles.note}>Sorted by name within each group.</p>
    </div>
  );
};
