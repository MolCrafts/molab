/** The runs nearest to this one by parameters: what differs, and how they ended. */

import {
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
import { type JSX, useMemo } from "react";
import { Muted } from "@/app/components/entity/view";
import { latestValue } from "@/app/renderers/experiment/experimentMetricsModel";
import {
  type CloseRun,
  isSet,
  type ParameterRun,
  parameterText,
} from "@/app/renderers/experiment/experimentParamsModel";
import { useTableParts } from "@/app/renderers/experiment/TableParts";
import { useMetricSeries } from "@/app/renderers/experiment/useMetricSeries";
import { statusWord } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatValue } from "@/lib/format";

const useStyles = makeStyles({
  side: { minWidth: 0, overflow: "auto" },
  differs: {
    display: "inline-flex",
    columnGap: tokens.spacingHorizontalL,
    whiteSpace: "nowrap",
  },
});

export interface SiblingRun extends ParameterRun {
  summary: RunSummary;
}

const MAX_RESULTS = 3;

export const ClosestRuns = ({
  closest,
  onOpenRun,
}: {
  closest: readonly CloseRun<SiblingRun>[];
  onOpenRun: (runId: string) => void;
}): JSX.Element => {
  const parts = useTableParts();
  const styles = useStyles();
  const runs = useMemo(() => closest.map(({ run }) => run.summary), [closest]);
  const { series, columns } = useMetricSeries(runs);
  const results = columns.filter((column) => column.result).slice(0, MAX_RESULTS);
  return (
    <div className={styles.side}>
      <Table size="small" className={parts.table} aria-label="Closest runs">
        <TableHeader>
          <TableRow>
            <TableHeaderCell className={parts.head}>What differs</TableHeaderCell>
            <TableHeaderCell className={parts.head}>Status</TableHeaderCell>
            {results.map((column) => (
              <TableHeaderCell
                key={column.key}
                className={parts.head}
                button={{ className: parts.numberHead }}
              >
                {column.title}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {closest.map(({ run, differs }) => (
            <TableRow key={run.id}>
              <TableCell className={parts.cell}>
                <Link as="button" onClick={() => onOpenRun(run.id)}>
                  <span className={styles.differs}>
                    {differs.length === 0
                      ? "Same parameters"
                      : differs.map((key) => (
                          <span key={key}>
                            {key}{" "}
                            {isSet(run.parameters[key])
                              ? parameterText(run.parameters[key])
                              : "not set"}
                          </span>
                        ))}
                  </span>
                </Link>
              </TableCell>
              <TableCell className={parts.cell}>
                <span className={parts.inline}>
                  <StatusIcon status={run.status} />
                  {run.status !== "succeeded" && <Muted>{statusWord(run.status)}</Muted>}
                </span>
              </TableCell>
              {results.map((column) => (
                <TableCell key={column.key} className={parts.number}>
                  {formatValue(latestValue(series.get(run.id), column.key))}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
