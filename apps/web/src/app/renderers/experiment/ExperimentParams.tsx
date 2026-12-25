/**
 * Experiment · Parameters (Figma 214:6466): every key the runs set, in three
 * sections. Parameters (set on more than one run): a "varies" tag, each value
 * as a tag with its run count and its runs by status (the glyph's tooltip says
 * "Stopped · 5 runs" and what that means), the runs it covers, and "Group Runs
 * by X". Identifier: a job id unique to each run, so not compared. Set on one
 * run: the value and the run. A declared space with combinations no run has
 * covered offers to sweep them.
 */
import {
  Button,
  Link,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { type JSX, useMemo } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { useExperimentLayout } from "@/app/renderers/experiment/experimentLayout";
import {
  type ParameterRow,
  parametersModel,
} from "@/app/renderers/experiment/experimentParamsModel";
import { missingCellCount } from "@/app/renderers/experiment/experimentStory";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { StatusCounts } from "@/app/renderers/experiment/StatusCounts";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  row: {
    display: "grid",
    gridTemplateColumns: `${ui.column.name} ${ui.column.short} minmax(0, 1fr) ${ui.column.identity} ${ui.column.name}`,
    columnGap: tokens.spacingHorizontalM,
    alignItems: "center",
    minHeight: ui.row.medium,
    paddingBlock: tokens.spacingVerticalXS,
    ...shorthands.borderBottom(ui.marker.hairline, "solid", tokens.colorNeutralStroke2),
    fontSize: tokens.fontSizeBase300,
  },
  oneRow: {
    display: "grid",
    gridTemplateColumns: `${ui.measure.narrow} minmax(0, 1fr) auto`,
    columnGap: tokens.spacingHorizontalM,
    alignItems: "center",
    minHeight: ui.row.regular,
    ...shorthands.borderBottom(ui.marker.hairline, "solid", tokens.colorNeutralStroke2),
  },
  key: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground2 },
  varies: {
    justifySelf: "start",
    paddingInline: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: ui.glyph.large,
  },
  tags: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalXXS,
  },
  tag: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    height: ui.row.small,
    paddingInline: tokens.spacingHorizontalS,
    ...shorthands.border(ui.marker.hairline, "solid", tokens.colorNeutralStroke1),
    borderRadius: tokens.borderRadiusMedium,
    fontSize: tokens.fontSizeBase200,
  },
  value: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase300 },
  link: { justifySelf: "end", textAlign: "end" },
  summary: { display: "flex", alignItems: "baseline", gap: tokens.spacingHorizontalM },
});

export interface ExperimentParamsProps {
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  facts: readonly RunFacts[];
  onGroupRuns: (key: string) => void;
  onFilterRuns: (filter: string) => void;
  onOpenRun: (runId: string) => void;
  onSweep: () => void;
}

/** How many keys the Parameters section lists: the tab's count. */
export const parameterCount = (facts: readonly RunFacts[]): number =>
  parametersModel(facts).parameters.length;

export const ExperimentParams = ({
  experiment,
  runs,
  facts,
  onGroupRuns,
  onFilterRuns,
  onOpenRun,
  onSweep,
}: ExperimentParamsProps): JSX.Element => {
  const layout = useExperimentLayout();
  const styles = useStyles();
  const model = useMemo(() => parametersModel(facts), [facts]);
  const missing = missingCellCount(experiment.parameterSpace, [...runs]);

  if (facts.length === 0) {
    return (
      <div className={layout.page}>
        <EmptyState title="No runs, so no parameters yet" density="compact" />
      </div>
    );
  }

  const row = (entry: ParameterRow, identifier = false): JSX.Element => (
    <div key={entry.key} className={styles.row}>
      <span className={styles.key}>{entry.key}</span>
      {entry.varies && !identifier ? <span className={styles.varies}>varies</span> : <span />}
      {entry.summary ? (
        <span className={styles.summary}>
          {entry.summary}
          {entry.shared ? (
            <Link as="button" onClick={() => onFilterRuns(`${entry.key}:${entry.shared?.raw}`)}>
              {entry.shared.raw} is set on {entry.shared.count} runs
            </Link>
          ) : null}
        </span>
      ) : entry.varies ? (
        <span className={styles.tags}>
          {entry.tags.map((tag) => (
            <span key={tag.raw} className={styles.tag}>
              <span className={layout.mono}>{tag.text}</span>
              <span className={layout.caption}>{tag.count}</span>
              <StatusCounts segments={tag.statuses} />
            </span>
          ))}
        </span>
      ) : (
        <span className={styles.value}>{entry.tags[0]?.text}</span>
      )}
      <span className={layout.caption}>{entry.scope}</span>
      {entry.varies && !identifier ? (
        <Link as="button" className={styles.link} onClick={() => onGroupRuns(entry.key)}>
          Group Runs by {entry.key}
        </Link>
      ) : (
        <span />
      )}
    </div>
  );

  return (
    <div className={layout.page}>
      <div className={layout.stack}>
        <section className={layout.section} aria-label="Parameters">
          <h2 className={layout.heading}>
            Parameters
            <span className={layout.caption}>
              {model.parameters.length}, set on more than one run
            </span>
          </h2>
          <div className={layout.list}>{model.parameters.map((entry) => row(entry))}</div>
        </section>
        {model.identifiers.length > 0 ? (
          <section className={layout.section} aria-label="Identifier">
            <h2 className={layout.heading}>
              Identifier
              <span className={layout.caption}>unique to each run, so not compared</span>
            </h2>
            <div className={layout.list}>{model.identifiers.map((entry) => row(entry, true))}</div>
          </section>
        ) : null}
        {model.single.length > 0 ? (
          <section className={layout.section} aria-label="Set on one run">
            <h2 className={layout.heading}>
              Set on one run
              <span className={layout.caption}>{model.single.length}</span>
            </h2>
            <div className={layout.list}>
              {model.single.map((entry) => (
                <div key={entry.key} className={styles.oneRow}>
                  <span className={styles.key}>{entry.key}</span>
                  <span className={styles.value}>{entry.text}</span>
                  <span className={mergeClasses(styles.link, layout.label)}>
                    <Link as="button" onClick={() => onOpenRun(entry.run.id)}>
                      {entry.run.label}
                    </Link>{" "}
                    {entry.run.jobId ? <span className={layout.job}>{entry.run.jobId}</span> : null}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
        {missing > 0 ? (
          <div>
            <Button onClick={onSweep}>Sweep the {missing} not run…</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
