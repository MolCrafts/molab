/**
 * Run Parameters: a note naming the nearest sibling ("Same parameters as
 * 6843334 except the job id"), the run's parameters — a "varies" tag on each
 * value that differs across the experiment, with the set it takes there, and
 * what the experiment declares the parameter means — then the run's identity,
 * each id one copy away.
 */

import { Badge, Link, makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { InfoRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useMemo } from "react";
import { CopyButton } from "@/app/components/entity";
import type { AssetSummary, ExperimentSummary, RunSummary } from "@/app/types";
import { buildRunLabel, formatDateTime } from "@/lib/format";
import { parameterTable } from "./runParamsModel";
import { useRunSiblings } from "./useRunSiblings";

const useStyles = makeStyles({
  root: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalXXL,
    maxWidth: "1120px",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXL,
    boxSizing: "border-box",
    minWidth: 0,
  },
  note: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    margin: 0,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  section: { display: "grid", gap: tokens.spacingVerticalS, minWidth: 0 },
  heading: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalS,
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  count: {
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground3,
  },
  table: {
    margin: 0,
    ...shorthands.borderTop(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  row: {
    display: "grid",
    gridTemplateColumns: "192px minmax(0, 1fr) 24px",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minHeight: "30px",
    paddingBlock: tokens.spacingVerticalXXS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  key: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground2 },
  value: {
    display: "flex",
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: tokens.spacingHorizontalM,
    minWidth: 0,
    margin: 0,
  },
  mono: { fontFamily: tokens.fontFamilyMonospace, overflowWrap: "anywhere" },
  plain: { fontVariantNumeric: "tabular-nums" },
  tag: { alignSelf: "center", fontWeight: tokens.fontWeightRegular },
  inherit: { fontSize: "inherit" },
  aside: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground3 },
});

export interface RunParamsProps {
  run: RunSummary;
  experiment: ExperimentSummary | undefined;
  assets: readonly AssetSummary[];
  onOpenRun?: (runId: string) => void;
  onOpenAsset?: (assetId: string) => void;
}

const Row = ({
  name,
  children,
  copy,
}: {
  name: string;
  children: ReactNode;
  copy?: { value: string; label: string };
}): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.row}>
      <dt className={styles.key}>{name}</dt>
      <dd className={styles.value}>{children}</dd>
      <dd className={styles.value}>
        {copy ? <CopyButton value={copy.value} label={copy.label} /> : null}
      </dd>
    </div>
  );
};

export const RunParams = ({
  run,
  experiment,
  assets,
  onOpenRun,
  onOpenAsset,
}: RunParamsProps): JSX.Element => {
  const styles = useStyles();
  const { siblings } = useRunSiblings(run);
  const table = useMemo(
    () => parameterTable(run, siblings, experiment?.parameterSpace ?? {}),
    [run, siblings, experiment?.parameterSpace],
  );
  const baselineLabel = table.baseline
    ? buildRunLabel(table.baseline.parameters).jobId || table.baseline.title
    : null;
  const inputs = run.inputs ?? [];

  return (
    <div className={styles.root}>
      {table.baseline ? (
        <p className={styles.note}>
          <InfoRegular aria-hidden />
          <span>
            Same parameters as{" "}
            <Link
              className={styles.inherit}
              onClick={() => table.baseline && onOpenRun?.(table.baseline.id)}
            >
              {baselineLabel}
            </Link>{" "}
            {table.differs.length > 0
              ? `except ${table.differs.join(", ")}`
              : "and the same values"}
            .
            {table.rows.some((row) => row.varies)
              ? ' A "varies" tag marks values that differ across this experiment.'
              : ""}
          </span>
        </p>
      ) : null}

      <section className={styles.section} aria-label="Parameters">
        <h2 className={styles.heading}>
          Parameters <span className={styles.count}>{table.rows.length}</span>
        </h2>
        <dl className={styles.table}>
          {table.rows.map((row) => (
            <Row
              key={row.key}
              name={row.key}
              copy={row.identifier ? { value: row.raw, label: row.key } : undefined}
            >
              <span className={row.identifier ? styles.mono : styles.plain}>{row.value}</span>
              {row.varies ? (
                <Badge
                  className={styles.tag}
                  size="small"
                  appearance="tint"
                  color="brand"
                  shape="rounded"
                >
                  varies
                </Badge>
              ) : null}
              {row.varies && row.values.length > 0 ? (
                <span className={styles.aside}>of {row.values.join(", ")}</span>
              ) : null}
              {/* A varied value's set says more than its definition; a fixed one gets its meaning. */}
              {row.description && !row.varies ? (
                <span className={styles.aside}>{row.description}</span>
              ) : null}
            </Row>
          ))}
        </dl>
      </section>

      <section className={styles.section} aria-label="Identity">
        <h2 className={styles.heading}>Identity</h2>
        <dl className={styles.table}>
          <Row name="Run id" copy={{ value: run.id, label: "run id" }}>
            <span className={styles.mono}>{run.id}</span>
          </Row>
          {run.definitionHash ? (
            <Row name="Definition" copy={{ value: run.definitionHash, label: "definition hash" }}>
              <span className={styles.mono}>{run.definitionHash}</span>
            </Row>
          ) : null}
          {run.experimentRevisionId ? (
            <Row
              name="Experiment revision"
              copy={{ value: run.experimentRevisionId, label: "experiment revision" }}
            >
              <span className={styles.mono}>{run.experimentRevisionId}</span>
            </Row>
          ) : null}
          <Row name="Created">{formatDateTime(run.createdAt)}</Row>
          <Row name="Inputs">
            {inputs.length === 0
              ? "No inputs"
              : inputs.map((assetId) => {
                  const asset = assets.find((candidate) => candidate.id === assetId);
                  return (
                    <Link key={assetId} onClick={() => onOpenAsset?.(assetId)}>
                      {asset?.name ?? assetId}
                    </Link>
                  );
                })}
          </Row>
        </dl>
      </section>
    </div>
  );
};
