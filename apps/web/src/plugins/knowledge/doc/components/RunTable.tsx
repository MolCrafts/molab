import {
  makeStyles,
  mergeClasses,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

/**
 * `<molab-run-table experiment=… columns=… where=… limit=…>` (L10): a live
 * query of one experiment's runs — status glyph, run label, then one column
 * per name: the run's parameter, else its scalar result. A row click previews
 * the run, a double-click opens it.
 */

import { ArrowSyncRegular, TableRegular } from "@fluentui/react-icons";
import { type JSX, type KeyboardEvent, useMemo } from "react";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { usePreview } from "@/app/preview/PreviewContext";
import { varyingParameterKeys } from "@/app/renderers/entityWorkbenchData";
import { runLabel } from "@/app/runs/runTitle";
import type { RunSummary } from "@/app/types";
import type { DocComponentProps, DocComponentSpec } from "../context";
import { ComponentFrame } from "../frame";
import { runPreviewTarget, useDocExperiment, useRunResults } from "./docRuns";
import {
  formatCell,
  formatWhere,
  matchesWhere,
  parseColumns,
  parseLimit,
  parseWhere,
  runValue,
  type WhereCondition,
} from "./runQuery";

const useLayoutStyles = makeStyles({
  tr: {
    height: ui.row.small,
    cursor: "pointer",
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground2,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  td: {
    ...resultTableLayout.description,
    paddingInline: tokens.spacingHorizontalM,
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  identifier: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  rowTd: {
    paddingInline: tokens.spacingHorizontalM,
    whiteSpace: "nowrap",
  },
  rowTd2: {
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
  },
  rowTd3: {
    textAlign: "left",
  },
  rowTd4: {
    color: tokens.colorNeutralForeground2,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  table: {
    ...resultTableLayout.table,
    borderCollapse: "collapse",
  },
  runTableTr: {
    height: ui.row.small,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  th: {
    ...resultTableLayout.description,
    paddingInline: tokens.spacingHorizontalM,
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
  },
  runTableTh: {
    ...resultTableLayout.compact,
    paddingInline: tokens.spacingHorizontalM,
    fontWeight: tokens.fontWeightRegular,
    whiteSpace: "nowrap",
  },
  numericHeading: resultTableLayout.numericHeading,
  runTableTr2: {
    height: ui.row.small,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  runTableTd: {
    paddingInline: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground2,
  },
});

const NAME = "molab-run-table";

const NO_RUNS: readonly RunSummary[] = [];

type Results = ReturnType<typeof useRunResults>["byRun"];

/** A column read from a result, not a parameter, needs the outputs query. */
const needsResults = (keys: readonly string[], runs: readonly RunSummary[]): boolean =>
  keys.some((key) => !runs.some((run) => key in (run.parameters ?? {})));

const selectRuns = (
  runs: readonly RunSummary[],
  conditions: readonly WhereCondition[],
  results: Results,
  limit: number | null,
): RunSummary[] => {
  const kept = runs.filter((run) =>
    matchesWhere(conditions, (key) => runValue(run.parameters ?? {}, results.get(run.id), key)),
  );
  return limit === null ? kept : kept.slice(0, limit);
};

const Row = ({
  run,
  columns,
  numeric,
  results,
}: {
  run: RunSummary;
  columns: readonly string[];
  numeric: ReadonlySet<string>;
  results: Results;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const preview = usePreview();
  const target = runPreviewTarget(run);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Enter") preview.open(target);
    if (event.key === " ") {
      event.preventDefault();
      preview.preview(target);
    }
  };
  return (
    <TableRow
      tabIndex={0}
      title={run.id}
      onClick={() => preview.preview(target)}
      onDoubleClick={() => preview.open(target)}
      onKeyDown={onKeyDown}
      className={layoutStyles.tr}
    >
      <TableCell className={layoutStyles.td}>
        <span className={layoutStyles.row}>
          <StatusIcon status={run.status} />
          <span className={layoutStyles.identifier}>{runLabel(run)}</span>
        </span>
      </TableCell>
      {columns.map((column) => {
        const cell = formatCell(runValue(run.parameters ?? {}, results.get(run.id), column));
        return (
          <TableCell
            key={column}
            className={mergeClasses(
              layoutStyles.rowTd,
              numeric.has(column) ? layoutStyles.rowTd2 : layoutStyles.rowTd3,
              cell.text === "—" && layoutStyles.rowTd4,
            )}
          >
            {cell.text}
          </TableCell>
        );
      })}
    </TableRow>
  );
};

const Footer = ({ name, where }: { name: string; where: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <>
      <ArrowSyncRegular aria-hidden className={layoutStyles.icon} />
      <span className={layoutStyles.label}>
        {["live", name, where].filter(Boolean).join(" · ")}
      </span>
    </>
  );
};

export const RunTable = ({ attrs }: DocComponentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const found = useDocExperiment(attrs.experiment);
  const runs = found?.runs ?? NO_RUNS;
  const where = useMemo(() => parseWhere(attrs.where), [attrs.where]);
  const columns = useMemo(() => {
    const written = parseColumns(attrs.columns);
    return written.length > 0 ? written : varyingParameterKeys(runs).sort();
  }, [attrs.columns, runs]);
  const wanted = useMemo(
    () => [...columns, ...where.conditions.map((condition) => condition.key)],
    [columns, where.conditions],
  );
  const { byRun } = useRunResults(found?.experiment.id ?? null, needsResults(wanted, runs));
  const rows = useMemo(
    () => selectRuns(runs, where.conditions, byRun, parseLimit(attrs.limit)),
    [runs, where.conditions, byRun, attrs.limit],
  );
  const numeric = useMemo(
    () =>
      new Set(
        columns.filter((column) =>
          rows.some(
            (run) => formatCell(runValue(run.parameters ?? {}, byRun.get(run.id), column)).numeric,
          ),
        ),
      ),
    [columns, rows, byRun],
  );

  if (!attrs.experiment) {
    return (
      <ErrorBar
        sentence="Could not display the run table."
        explanation="Needs an experiment=molab:experiment/… attribute."
      />
    );
  }
  if (!found) {
    return (
      <ErrorBar
        sentence="Could not display the run table."
        explanation={`${attrs.experiment} does not resolve.`}
      />
    );
  }
  if (where.invalid.length > 0) {
    return (
      <ErrorBar
        sentence="Could not display the run table."
        explanation={`Cannot read where: ${where.invalid.join(", ")}`}
      />
    );
  }
  return (
    <ComponentFrame
      label={`Runs of ${found.experiment.name}`}
      footer={<Footer name={found.experiment.name} where={formatWhere(where.conditions)} />}
    >
      <Table className={layoutStyles.table}>
        <TableHeader>
          <TableRow className={layoutStyles.runTableTr}>
            <TableHeaderCell scope="col" className={layoutStyles.th}>
              run
            </TableHeaderCell>
            {columns.map((column) => (
              <TableHeaderCell
                key={column}
                scope="col"
                className={layoutStyles.runTableTh}
                button={{
                  className: numeric.has(column) ? layoutStyles.numericHeading : undefined,
                }}
              >
                {column}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow className={layoutStyles.runTableTr2}>
              <TableCell colSpan={columns.length + 1} className={layoutStyles.runTableTd}>
                {runs.length === 0 ? "No runs yet." : "No run matches."}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((run) => (
              <Row key={run.id} run={run} columns={columns} numeric={numeric} results={byRun} />
            ))
          )}
        </TableBody>
      </Table>
    </ComponentFrame>
  );
};

export const runTableSpec: DocComponentSpec = {
  name: NAME,
  label: "Run table",
  description: "A live query of an experiment's runs: status, parameters, results",
  keywords: ["runs", "table", "query", "results", "parameters", "where"],
  icon: TableRegular,
  template: { experiment: "molab:experiment/", columns: "" },
  Component: RunTable,
};
