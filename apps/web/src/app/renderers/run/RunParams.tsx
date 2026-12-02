import { Button, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";

/**
 * Params view (Figma L04-6): the run's parameter values with their units,
 * whether each is swept or fixed for the experiment, and how it compares with
 * the baseline — the nearest sibling, named once at the top. Then the inputs
 * it opens and its identity (run id, definition hash, workflow).
 */

import { type JSX, type ReactNode, useMemo } from "react";
import { CopyButton, OverviewCanvas } from "@/app/components/entity";
import {
  baselineOf,
  type ComparedRun,
  type ParameterRow,
  parameterRows,
} from "@/app/renderers/run/runCompare";
import { useRunSiblings } from "@/app/renderers/run/useRunSiblings";
import { runLabel } from "@/app/runs/runTitle";
import type { AssetSummary, RunSummary } from "@/app/types";

const useLayoutStyles = makeStyles({
  section: {
    maxWidth: "45rem",
  },
  header: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalM,
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingBottom: "4px",
  },
  h2: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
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
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  grid: {
    display: "grid",
    height: "1.75rem",
    gridTemplateColumns: "13rem 11rem minmax(0,1fr)",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalL,
    paddingInline: tokens.spacingHorizontalS,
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
    minWidth: "0",
    alignItems: "center",
    gap: "4px",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  copyButton: {
    opacity: 0,
    "[data-hover-group]:hover &": {
      opacity: 1,
    },
    "&:focus-visible": {
      opacity: 1,
    },
  },
  rowDd: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  runParamsCaption: {
    paddingInline: tokens.spacingHorizontalS,
    paddingBlock: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runParamsRow: {
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorStatusWarningForeground1,
  },
  runParamsRow2: {
    color: tokens.colorNeutralForeground1,
  },
  runParamsLabel: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  runParamsRow3: {
    color: tokens.colorNeutralForeground2,
  },
});

const Table = ({
  title,
  readout,
  children,
}: {
  title: string;
  readout?: ReactNode;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section aria-label={title} className={layoutStyles.section}>
      <header className={layoutStyles.header}>
        <h2 className={layoutStyles.h2}>{title}</h2>
        {readout ? <span className={layoutStyles.caption}>{readout}</span> : null}
      </header>
      <dl className={layoutStyles.dl}>{children}</dl>
    </section>
  );
};

const Row = ({
  name,
  value,
  note,
  valueClassName,
  copy,
}: {
  name: string;
  value: ReactNode;
  note?: ReactNode;
  valueClassName?: string;
  copy?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div data-hover-group="" className={layoutStyles.grid}>
      <dt className={layoutStyles.dt}>{name}</dt>
      <dd className={mergeClasses(layoutStyles.dd, valueClassName)}>
        <span className={layoutStyles.label} title={typeof value === "string" ? value : undefined}>
          {value}
        </span>
        {copy ? <CopyButton value={copy} label={name} className={layoutStyles.copyButton} /> : null}
      </dd>
      <dd className={layoutStyles.rowDd}>{note}</dd>
    </div>
  );
};

const roleNote = (row: ParameterRow): string =>
  row.role === "fixed"
    ? "fixed for the experiment"
    : row.differs === null
      ? "swept"
      : row.differs
        ? "swept · differs from the baseline"
        : "swept · same as the baseline";

const shortHash = (hash: string): string => {
  const [scheme, digest] = hash.includes(":") ? hash.split(":", 2) : ["", hash];
  const body = digest ?? "";
  const short = body.length > 12 ? `${body.slice(0, 4)}…${body.slice(-4)}` : body;
  return scheme ? `${scheme}:${short}` : short;
};

export const RunParams = ({
  run,
  assets,
  workflowLabel,
  onPreviewRun,
  onPreviewAsset,
}: {
  run: RunSummary;
  assets: readonly AssetSummary[];
  /** The experiment's workflow (a document name or a code locator). */
  workflowLabel: string | null;
  onPreviewRun?: (runId: string) => void;
  onPreviewAsset?: (assetId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { siblings } = useRunSiblings(run);
  const { rows, baseline } = useMemo(() => {
    const self: ComparedRun = {
      id: run.id,
      title: runLabel(run),
      parameters: run.parameters ?? {},
      status: run.status,
    };
    const others = siblings.filter((sibling) => sibling.id !== run.id);
    const nearest = baselineOf(self, others);
    return { rows: parameterRows(self, others, nearest), baseline: nearest };
  }, [run, siblings]);
  const inputs = run.inputs ?? [];

  return (
    <OverviewCanvas>
      <Table
        title="Parameters"
        readout={
          baseline ? (
            <span className={layoutStyles.row}>
              baseline
              <Button
                appearance="transparent"
                type="button"
                onClick={() => onPreviewRun?.(baseline.id)}
                className={layoutStyles.identifier}
              >
                {baseline.title}
              </Button>
            </span>
          ) : null
        }
      >
        {rows.length === 0 ? (
          <p className={layoutStyles.runParamsCaption}>No parameters</p>
        ) : (
          rows.map((row) => (
            <Row
              key={row.key}
              name={row.key}
              value={row.value}
              note={roleNote(row)}
              valueClassName={row.differs ? layoutStyles.runParamsRow : layoutStyles.runParamsRow2}
            />
          ))
        )}
      </Table>

      {inputs.length > 0 ? (
        <Table title="Inputs">
          {inputs.map((assetId) => {
            const asset = assets.find((candidate) => candidate.id === assetId);
            return (
              <Row
                key={assetId}
                name={asset?.kind ?? "asset"}
                value={
                  <Button
                    appearance="transparent"
                    type="button"
                    onClick={() => onPreviewAsset?.(assetId)}
                    className={layoutStyles.runParamsLabel}
                  >
                    {asset?.name ?? assetId}
                  </Button>
                }
                note={["asset", asset?.scopeKind].filter(Boolean).join(" · ")}
              />
            );
          })}
        </Table>
      ) : null}

      <Table title="Identity">
        <Row
          name="run id"
          value={run.id}
          copy={run.id}
          valueClassName={layoutStyles.runParamsRow2}
        />
        {run.definitionHash ? (
          <Row
            name="definition"
            value={shortHash(run.definitionHash)}
            copy={run.definitionHash}
            valueClassName={layoutStyles.runParamsRow2}
          />
        ) : null}
        {workflowLabel ? (
          <Row
            name="workflow"
            value={
              run.experimentRevisionId
                ? `${workflowLabel} · ${shortHash(run.experimentRevisionId)}`
                : workflowLabel
            }
            valueClassName={layoutStyles.runParamsRow2}
          />
        ) : null}
        <Row
          name="path"
          value={run.path}
          copy={run.path}
          valueClassName={layoutStyles.runParamsRow3}
        />
      </Table>
    </OverviewCanvas>
  );
};
