/**
 * Experiment Params (Figma L03-6): the parameter space. Each swept key with
 * its kind and unit; each value with how many runs used it and their outcome
 * glyphs; a declared value no run has used yet, dashed. Fixed values below.
 * When declared combinations are missing, “Sweep the n not run…” offers them.
 */
import { Button, makeStyles, shorthands, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { OverviewCanvas } from "@/app/components/entity";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { missingCellCount } from "@/app/renderers/experiment/experimentStory";
import { formatParameterValue, parameterUnit } from "@/app/runs/runTitle";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { StatusBadge } from "@/components/workbench/StatusBadge";

const useLayoutStyles = makeStyles({
  row: {
    display: "inline-flex",
    height: "24px",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("dashed"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  cellRow: {
    display: "inline-flex",
    height: "24px",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: tokens.spacingHorizontalS,
  },
  cellIdentifier: {
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorNeutralForeground1,
  },
  cellCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  cellRow2: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
  cellCaption2: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  text: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  header: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalM,
    paddingBottom: "4px",
  },
  h2: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  experimentParamsCaption: {
    marginLeft: "auto",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  dl: {
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderTopStyle: "solid",
      borderTopWidth: "1px",
      borderBottomWidth: "1px",
      ...shorthands.borderColor(tokens.colorNeutralStroke2),
    },
    borderBlockStyle: "solid",
    borderBlockWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "12rem 7rem minmax(0,1fr)",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    paddingBlock: "4px",
  },
  dt: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  dd: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  experimentParamsH2: {
    paddingBottom: "4px",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  experimentParamsGrid: {
    display: "grid",
    height: "1.75rem",
    gridTemplateColumns: "12rem minmax(0,1fr)",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
  },
  experimentParamsRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
  },
});

/** Glyphs drawn per value before the rest are counted. */
const MAX_GLYPHS = 12;

interface ValueCell {
  key: string;
  value: unknown;
  runs: RunSummary[];
}

const sameValue = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right) || String(left) === String(right);

const compareValues = (left: unknown, right: unknown): number =>
  typeof left === "number" && typeof right === "number"
    ? left - right
    : String(left).localeCompare(String(right), undefined, { numeric: true });

const kindOf = (key: string, values: readonly unknown[]): string => {
  if (values.every((value) => typeof value === "number")) {
    const unit = parameterUnit(key);
    return unit ? `number · ${unit}` : "number";
  }
  if (values.every((value) => typeof value === "boolean")) return "boolean";
  return values.every((value) => typeof value === "string") ? "word" : "value";
};

/** Every key: the values runs used plus the ones the space declares. */
const parameterCells = (
  space: Record<string, unknown>,
  runs: readonly RunSummary[],
): { key: string; cells: ValueCell[] }[] => {
  const keys = [
    ...new Set([
      ...Object.keys(space),
      ...runs.flatMap((run) => Object.keys(run.parameters ?? {})),
    ]),
  ].sort();
  return keys.map((key) => {
    const declared = Array.isArray(space[key]) ? (space[key] as unknown[]) : [];
    const values: unknown[] = [];
    for (const value of [
      ...declared,
      ...runs.flatMap((run) =>
        run.parameters && key in run.parameters ? [run.parameters[key]] : [],
      ),
    ]) {
      if (!values.some((seen) => sameValue(seen, value))) values.push(value);
    }
    return {
      key,
      cells: values.sort(compareValues).map((value) => ({
        key,
        value,
        runs: runs.filter(
          (run) => run.parameters && key in run.parameters && sameValue(run.parameters[key], value),
        ),
      })),
    };
  });
};

const Cell = ({ cell }: { cell: ValueCell }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const label = formatParameterValue(cell.key, cell.value);
  if (cell.runs.length === 0) {
    return (
      <span title={`${cell.key} = ${label}: declared, not run yet`} className={layoutStyles.row}>
        <span className={layoutStyles.identifier}>{label}</span>
        <span className={layoutStyles.caption}>not run</span>
      </span>
    );
  }
  const shown = cell.runs.slice(0, MAX_GLYPHS);
  return (
    <span
      title={`${cell.key} = ${label}: ${cell.runs.length} runs`}
      className={layoutStyles.cellRow}
    >
      <span className={layoutStyles.cellIdentifier}>{label}</span>
      <span className={layoutStyles.cellCaption}>{cell.runs.length}</span>
      <span className={layoutStyles.cellRow2}>
        {shown.map((run) => (
          <StatusBadge key={run.id} status={run.status} />
        ))}
        {cell.runs.length > shown.length ? (
          <span className={layoutStyles.cellCaption2}>+{cell.runs.length - shown.length}</span>
        ) : null}
      </span>
    </span>
  );
};

export const ExperimentParams = ({
  experiment,
  runs,
  onSweep,
  onNewRun,
}: {
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  onSweep: () => void;
  onNewRun: () => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const space = experiment.parameterSpace ?? {};
  const keys = parameterCells(space, runs);
  const swept = keys.filter((entry) => entry.cells.length > 1);
  const fixed = keys.filter((entry) => entry.cells.length === 1);
  const missing = missingCellCount(space, runs);
  const notRunValues = swept.reduce(
    (count, entry) => count + entry.cells.filter((cell) => cell.runs.length === 0).length,
    0,
  );
  const combinations = new Set(
    runs.map((run) => JSON.stringify(swept.map((entry) => run.parameters?.[entry.key]))),
  ).size;

  if (keys.length === 0) {
    return (
      <OverviewCanvas>
        <EmptyState
          title="No parameters yet"
          action={<Button onClick={onNewRun}>New run</Button>}
        />
      </OverviewCanvas>
    );
  }

  return (
    <OverviewCanvas>
      {swept.length > 0 ? (
        <section aria-label="Swept parameters">
          <header className={layoutStyles.header}>
            <h2 className={layoutStyles.h2}>Swept</h2>
            <span className={layoutStyles.experimentParamsCaption}>
              {swept.length} {swept.length === 1 ? "parameter" : "parameters"} · {combinations}{" "}
              {combinations === 1 ? "combination" : "combinations"} run
              {notRunValues > 0
                ? ` · ${notRunValues} declared ${notRunValues === 1 ? "value" : "values"} not run`
                : ""}
            </span>
          </header>
          <dl className={layoutStyles.dl}>
            {swept.map((entry) => (
              <div key={entry.key} className={layoutStyles.grid}>
                <dt className={layoutStyles.dt}>{entry.key}</dt>
                <dd className={layoutStyles.cellCaption2}>
                  {kindOf(
                    entry.key,
                    entry.cells.map((cell) => cell.value),
                  )}
                </dd>
                <dd className={layoutStyles.dd}>
                  {entry.cells.map((cell) => (
                    <Cell key={JSON.stringify(cell.value)} cell={cell} />
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {fixed.length > 0 ? (
        <section aria-label="Fixed parameters">
          <h2 className={layoutStyles.experimentParamsH2}>Fixed for the experiment</h2>
          <dl className={layoutStyles.dl}>
            {fixed.map((entry) => (
              <div key={entry.key} className={layoutStyles.experimentParamsGrid}>
                <dt className={layoutStyles.dt}>{entry.key}</dt>
                <dd className={layoutStyles.dt}>
                  {formatParameterValue(entry.key, entry.cells[0]?.value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {missing > 0 ? (
        <div className={layoutStyles.experimentParamsRow}>
          <Button onClick={onSweep} appearance="secondary">
            Sweep the {missing} not run…
          </Button>
          <span className={layoutStyles.cellCaption2}>declared combinations with no run yet</span>
        </div>
      ) : null}
    </OverviewCanvas>
  );
};
