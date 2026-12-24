/** The ticked runs side by side: only what differs, and one curve of each. */

import {
  Body1Strong,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from "@fluentui/react-components";
import { CircleFilled } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { BarPick, DetailPane, Muted } from "@/app/components/entity/view";
import type { MetricColumn } from "@/app/renderers/experiment/metricColumns";
import { PaneChart } from "@/app/renderers/experiment/PaneChart";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import type { RunSeries } from "@/app/renderers/experiment/runSeriesModel";
import {
  compareName,
  compareRows,
  type RunColumn,
} from "@/app/renderers/experiment/runsTableModel";
import { useTableParts } from "@/app/renderers/experiment/TableParts";
import { statusWord } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { categoryColor, plot } from "@/lib/chart-tokens";
import { formatStep, formatValue } from "@/lib/format";
import { useUiTheme } from "@/lib/ui-theme";
import { ui } from "@/lib/ui-tokens";
import { keepIndices, perLineBudget } from "@/plugins/molplot/decimate";

const useStyles = makeStyles({
  side: { minWidth: 0, overflow: "auto" },
});

export const RunsCompare = ({
  facts,
  columns,
  metrics,
  series,
  onClose,
}: {
  facts: readonly RunFacts[];
  /** The table's visible columns. */
  columns: readonly RunColumn[];
  metrics: readonly MetricColumn[];
  series: ReadonlyMap<string, RunSeries>;
  onClose: () => void;
}): JSX.Element => {
  const parts = useTableParts();
  const styles = useStyles();
  const mode = useUiTheme();
  const curves = metrics.filter((metric) => !metric.result);
  const [asked, setAsked] = useState<string | null>(null);
  const curve = curves.find((metric) => metric.key === asked) ?? curves[0];
  const { parameters, results } = useMemo(() => compareRows(facts, columns), [facts, columns]);
  const [lead, ...others] = parameters;
  const rows = useMemo(
    () =>
      facts.flatMap((fact, index) => {
        const points =
          series.get(fact.id)?.series.find((item) => item.key === curve?.key)?.points ?? [];
        const name = compareName(fact, facts);
        const kept = keepIndices(
          points.map((point) => point.step),
          points.map((point) => point.y),
          perLineBudget(facts.length),
        );
        return kept.flatMap((at) => {
          const point = points[at];
          if (!point) return [];
          return {
            key: fact.id,
            x: point.step,
            y: point.y,
            color: categoryColor(index, mode),
            dash: "0",
            dot: false,
            tip: `${name}, step ${formatStep(point.step)}: ${formatValue(point.y)}`,
          };
        });
      }),
    [facts, series, curve?.key, mode],
  );
  const line = (label: string, values: readonly (string | JSX.Element)[]): JSX.Element => (
    <TableRow key={label}>
      <TableCell className={parts.cell}>
        <Muted>{label}</Muted>
      </TableCell>
      {facts.map((fact, index) => (
        <TableCell key={fact.id} className={parts.cell}>
          {values[index]}
        </TableCell>
      ))}
    </TableRow>
  );
  return (
    <DetailPane
      title="Compare"
      aside={<Muted>only what differs</Muted>}
      actions={
        curve && (
          <BarPick
            label="Curve"
            value={curve.key}
            options={curves.map(({ key }) => ({ value: key, label: key }))}
            onChange={setAsked}
          />
        )
      }
      height={ui.bottomPane.regular}
      columns={curve ? "minmax(0, 1fr) minmax(0, 1fr)" : undefined}
      onClose={onClose}
    >
      <div className={styles.side}>
        <Table size="small" className={parts.table} aria-label="What differs">
          <TableHeader>
            <TableRow>
              <TableHeaderCell className={parts.head}>{lead?.label ?? "Run"}</TableHeaderCell>
              {facts.map((fact, index) => (
                <TableHeaderCell key={fact.id}>
                  <span className={parts.inline}>
                    <CircleFilled
                      aria-hidden
                      fontSize={plot.font.label}
                      color={categoryColor(index, mode)}
                    />
                    <Body1Strong>{lead ? lead.values[index] || "not set" : fact.label}</Body1Strong>
                  </span>
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {others.map((row) => line(row.label, row.values))}
            {line(
              "Status",
              facts.map((fact) => (
                <span key={fact.id} className={parts.inline}>
                  <StatusIcon status={fact.status} />
                  {statusWord(fact.status)}
                </span>
              )),
            )}
            {results.map((row) => line(row.label, row.values))}
          </TableBody>
        </Table>
      </div>
      {curve && <PaneChart label={curve.title} xTitle="step" rows={rows} />}
    </DetailPane>
  );
};
