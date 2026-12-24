/**
 * One parameter in a pane: how the runs of each value ended and their mean of
 * a metric, the metric against the value, and the keys always set with it.
 */

import {
  Button,
  Link,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { GroupListRegular, OpenRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import {
  BarPick,
  countsOf,
  DetailPane,
  Muted,
  PaneSection,
  StatusCounts,
} from "@/app/components/entity/view";
import { latestValue } from "@/app/renderers/experiment/experimentMetricsModel";
import {
  alwaysSetWith,
  type ParameterKey,
  type ParameterRun,
} from "@/app/renderers/experiment/experimentParamsModel";
import { meanValue } from "@/app/renderers/experiment/metricColumns";
import { PaneChart } from "@/app/renderers/experiment/PaneChart";
import { useTableParts } from "@/app/renderers/experiment/TableParts";
import { useMetricSeries } from "@/app/renderers/experiment/useMetricSeries";
import type { RunSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { categoryColor } from "@/lib/chart-tokens";
import { formatValue } from "@/lib/format";
import { useUiTheme } from "@/lib/ui-theme";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  side: { minWidth: 0, minHeight: 0, overflow: "auto" },
  note: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minHeight: ui.row.regular,
  },
  grow: { flexGrow: 1 },
  mates: { display: "grid", justifyItems: "start", rowGap: tokens.spacingVerticalSNudge },
});

export interface ParameterPaneProps {
  entry: ParameterKey;
  keys: readonly ParameterKey[];
  runs: readonly RunSummary[];
  parameterRuns: readonly ParameterRun[];
  onSelect: (key: string) => void;
  onGroupRuns: (key: string) => void;
  onFilterRuns: (filter: string) => void;
  onOpenRun: (runId: string) => void;
  onClose: () => void;
}

/** The Runs filter of a key's values, or null when a value cannot be written in one. */
const filterOf = (entry: ParameterKey): string | null => {
  const values = entry.values.map(({ value }) => String(value));
  const plain = entry.values.every(({ value }) => typeof value !== "object");
  return plain && values.every((value) => !/[\s,]/.test(value))
    ? `${entry.key}:${values.join(",")}`
    : null;
};

export const ParameterPane = ({
  entry,
  keys,
  runs,
  parameterRuns,
  onSelect,
  onGroupRuns,
  onFilterRuns,
  onOpenRun,
  onClose,
}: ParameterPaneProps): JSX.Element => {
  const parts = useTableParts();
  const styles = useStyles();
  const mode = useUiTheme();
  const setOn = useMemo(() => new Set(entry.runs.map((run) => run.id)), [entry]);
  const unset = parameterRuns.filter((run) => !setOn.has(run.id));
  const toRead = useMemo(
    () => [...runs].sort((a, b) => Number(setOn.has(b.id)) - Number(setOn.has(a.id))),
    [runs, setOn],
  );
  const { read, series, columns } = useMetricSeries(toRead);
  const [asked, setAsked] = useState<string | null>(null);
  const metric = columns.find(({ key }) => key === asked) ?? columns.find(({ result }) => result);
  const mates = alwaysSetWith(entry, keys, parameterRuns.length);
  const filter = filterOf(entry);
  const numeric = entry.values.every(({ value }) => typeof value === "number");

  const rows = useMemo(
    () =>
      metric && numeric
        ? entry.values.flatMap(({ value, text, runs: members }) =>
            members.flatMap((run) => {
              const y = latestValue(series.get(run.id), metric.key);
              if (y === null) return [];
              return {
                key: run.id,
                x: Number(value),
                y,
                color: categoryColor(0, mode),
                dash: "0",
                dot: true,
                tip: `${entry.key} ${text}: ${formatValue(y)}`,
              };
            }),
          )
        : [],
    [entry, metric, numeric, series, mode],
  );
  const failed = entry.values.filter((value) => value.failed);

  const valueRow = (label: string, members: readonly ParameterRun[], quiet = false) => {
    const [only] = members;
    return (
      <TableRow key={`${label}${quiet}`}>
        <TableCell className={parts.cell}>{quiet ? <Muted>{label}</Muted> : label}</TableCell>
        <TableCell className={parts.cell}>
          {members.length === 1 && only ? (
            <span className={parts.inline}>
              <StatusIcon status={only.status} />
              <Link as="button" onClick={() => onOpenRun(only.id)}>
                Open run
              </Link>
            </span>
          ) : (
            <StatusCounts counts={countsOf(members.map((run) => run.status))} />
          )}
        </TableCell>
        {metric && (
          <TableCell className={parts.number}>
            {formatValue(
              meanValue(
                members.map((run) => run.id),
                series,
                metric.key,
              ),
            )}
          </TableCell>
        )}
      </TableRow>
    );
  };

  return (
    <DetailPane
      title={entry.key}
      height={ui.bottomPane.regular}
      columns={
        mates.length > 0
          ? `minmax(0, 2fr) minmax(0, 3fr) ${ui.column.wide}`
          : "minmax(0, 2fr) minmax(0, 3fr)"
      }
      actions={
        <>
          {entry.spread === "varies" && (
            <Button
              size="small"
              appearance="subtle"
              icon={<GroupListRegular />}
              onClick={() => onGroupRuns(entry.key)}
            >
              Group runs by this
            </Button>
          )}
          {filter && (
            <Button
              size="small"
              appearance="subtle"
              icon={<OpenRegular />}
              onClick={() => onFilterRuns(filter)}
            >
              Show runs
            </Button>
          )}
        </>
      }
      onClose={onClose}
    >
      <div className={styles.side}>
        <Table size="small" className={parts.table} aria-label={`Values of ${entry.key}`}>
          <TableHeader className={parts.header}>
            <TableRow>
              <TableHeaderCell className={parts.head}>Value</TableHeaderCell>
              <TableHeaderCell className={parts.head}>Runs</TableHeaderCell>
              {metric && (
                <TableHeaderCell className={parts.head} button={{ className: parts.numberHead }}>
                  Mean {metric.title}
                </TableHeaderCell>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {entry.values.map((value) => valueRow(value.text, value.runs))}
            {unset.length > 0 && valueRow("Not set", unset, true)}
          </TableBody>
        </Table>
      </div>
      <div className={styles.side}>
        <div className={styles.note}>
          {failed.length === 1 && failed[0] && (
            <>
              <StatusIcon status="failed" />
              <Muted>
                {failed[0].text} has no result,{" "}
                {failed[0].runs.length === 1
                  ? "its one run failed"
                  : `all ${failed[0].runs.length} runs failed`}
              </Muted>
            </>
          )}
          {read.size < runs.length && (
            <Muted>
              read from {read.size} of {runs.length} runs
            </Muted>
          )}
          <span className={styles.grow} />
          {metric && (
            <BarPick
              label="Metric"
              value={metric.key}
              options={columns.map(({ key }) => ({ value: key, label: key }))}
              onChange={setAsked}
            />
          )}
        </div>
        {metric && rows.length > 0 && (
          <PaneChart
            label={`${metric.title} against ${entry.key}`}
            xTitle={entry.key}
            xValues={entry.values.map(({ value }) => Number(value))}
            rows={rows}
          />
        )}
      </div>
      {mates.length > 0 && (
        <PaneSection title="Always set with">
          <div className={styles.mates}>
            {mates.map(({ key }) => (
              <Link key={key} as="button" onClick={() => onSelect(key)}>
                {key}
              </Link>
            ))}
          </div>
        </PaneSection>
      )}
    </DetailPane>
  );
};
