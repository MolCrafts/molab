/**
 * Experiment · Overview (Figma 213:6999): four readouts (Runs, Now, Wall time,
 * Last activity), the Outcome bar by status, Needs attention, then Run groups
 * by kind beside Recent runs.
 *
 * Needs attention lists the open set (owner decision 4): a run whose latest
 * attempt failed or was interrupted stays open until someone marks it
 * resolved, even after a rerun superseded it. Superseded runs sit in their
 * own group, each with its rerun's outcome, a secondary "Mark resolved", and
 * a group checkbox with "Mark N resolved" for all of them at once. Resolving
 * keeps the run's status glyph. No primary buttons in these lists.
 */

import {
  Button,
  Checkbox,
  Link,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ChevronRightRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { attentionCause, rerunOutcome } from "@/app/renderers/experiment/attentionCause";
import { CommandBlock } from "@/app/renderers/experiment/CommandBlock";
import { useExperimentLayout } from "@/app/renderers/experiment/experimentLayout";
import { headlineKey } from "@/app/renderers/experiment/experimentMetricsModel";
import {
  type AttentionItem,
  attentionModel,
  outcomeSegments,
  readouts,
  recentRuns,
  runGroups,
} from "@/app/renderers/experiment/experimentOverviewModel";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { StatusCounts } from "@/app/renderers/experiment/StatusCounts";
import { useRunSeries } from "@/app/renderers/experiment/useRunSeries";
import { resolvedByLine, useResolveRuns } from "@/app/runs/useResolveRuns";
import { statusColor, statusWord } from "@/app/status/vocabulary";
import type { RunSummary } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration, formatRelative } from "@/lib/format";

const useStyles = makeStyles({
  readouts: { display: "flex", flexWrap: "wrap", rowGap: tokens.spacingVerticalM },
  readout: {
    display: "flex",
    flexDirection: "column",
    minWidth: "120px",
    paddingInlineEnd: tokens.spacingHorizontalXXL,
    marginInlineEnd: tokens.spacingHorizontalXL,
    ...shorthands.borderRight("1px", "solid", tokens.colorNeutralStroke2),
    ":last-child": { ...shorthands.borderRight("0", "none", "transparent") },
  },
  readoutValue: {
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
  },
  bar: { display: "flex", gap: "2px", width: "100%", marginBlockStart: tokens.spacingVerticalS },
  // A Fluent Button centres its content and caps its width at 280 px: undo
  // both, or the swatch collapses to 0 px and the count floats mid-segment.
  segment: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "flex-start",
    gap: tokens.spacingVerticalS,
    minWidth: "24px",
    maxWidth: "none",
    paddingBlock: "0",
    paddingInline: "0",
    ...shorthands.border("0", "none", "transparent"),
    backgroundColor: "transparent",
    cursor: "pointer",
    textAlign: "start",
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    ":focus-visible": {
      outlineStyle: "solid",
      outlineWidth: "2px",
      outlineColor: tokens.colorStrokeFocus2,
    },
  },
  swatch: {
    display: "block",
    width: "100%",
    boxSizing: "border-box",
    height: "8px",
    borderRadius: tokens.borderRadiusSmall,
  },
  // Stopped is neutral (decision 1): a hollow bar, not a dark one.
  stoppedSwatch: {
    backgroundColor: tokens.colorNeutralBackground6,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke1),
  },
  attentionRow: {
    display: "grid",
    gridTemplateColumns: "24px minmax(0, 1fr) auto",
    columnGap: tokens.spacingHorizontalS,
    alignItems: "start",
    paddingBlock: tokens.spacingVerticalS,
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke2),
  },
  groupRow: { alignItems: "center", minHeight: "40px" },
  groupTitle: { fontSize: tokens.fontSizeBase300, fontWeight: tokens.fontWeightSemibold },
  attentionBody: { display: "flex", flexDirection: "column", gap: "2px", minWidth: "0" },
  title: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
    minWidth: "0",
  },
  runLink: { fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground1 },
  cause: { fontSize: tokens.fontSizeBase200, lineHeight: tokens.lineHeightBase200 },
  rerun: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  chevron: { width: "12px", height: "12px" },
  checkbox: { marginBlockStart: "-6px", marginInlineStart: "-8px" },
  columns: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
    gap: tokens.spacingHorizontalXXL,
  },
  groupLine: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto auto",
    columnGap: tokens.spacingHorizontalXL,
  },
  recentLine: {
    display: "grid",
    gridTemplateColumns: "16px minmax(0, 1fr) auto auto",
    columnGap: tokens.spacingHorizontalS,
  },
  right: { textAlign: "end", whiteSpace: "nowrap" },
  statusCol: { minWidth: "160px" },
  empty: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    maxWidth: "80ch",
  },
  emptyTitle: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS },
  emptyActions: { display: "flex", gap: tokens.spacingHorizontalS },
  text: { margin: "0", fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
});

export interface ExperimentOverviewProps {
  runs: readonly RunSummary[];
  facts: readonly RunFacts[];
  /** Open the Runs tab narrowed (`status`) or grouped (`group`). */
  onOpenRuns: (narrow?: { status?: string; group?: string }) => void;
  onOpenRun: (runId: string) => void;
  onOpenWorkflow: () => void;
  onRecordJob: () => void;
  onChanged: () => void;
}

/** Experiment acle · no runs (States board). */
const NoRuns = ({
  onOpenWorkflow,
  onRecordJob,
}: Pick<ExperimentOverviewProps, "onOpenWorkflow" | "onRecordJob">): JSX.Element => {
  const layout = useExperimentLayout();
  const styles = useStyles();
  return (
    <div className={styles.empty}>
      <h2 className={mergeClasses(layout.heading, styles.emptyTitle)}>
        <StatusIcon status="none" />
        No runs
      </h2>
      <p className={styles.text}>
        Nothing has run here yet. Run the workflow, or record a job that ran outside molab.
      </p>
      <CommandBlock code="molab run workflow.py" />
      <div className={styles.emptyActions}>
        <Button onClick={onOpenWorkflow}>Open workflow</Button>
        <Button onClick={onRecordJob}>Record a finished job…</Button>
      </div>
    </div>
  );
};

export const ExperimentOverview = ({
  runs,
  facts,
  onOpenRuns,
  onOpenRun,
  onOpenWorkflow,
  onRecordJob,
  onChanged,
}: ExperimentOverviewProps): JSX.Element => {
  const layout = useExperimentLayout();
  const styles = useStyles();
  const now = Date.now();
  const tiles = useMemo(() => readouts(facts), [facts]);
  const segments = useMemo(() => outcomeSegments(facts), [facts]);
  const attention = useMemo(() => attentionModel(facts), [facts]);
  const groups = useMemo(() => runGroups(facts), [facts]);
  const recent = useMemo(() => recentRuns(facts), [facts]);
  const resolve = useResolveRuns(onChanged);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [showResolved, setShowResolved] = useState(false);

  // The causes and reruns read the runs' metrics: the step they stopped at.
  const factById = useMemo(() => new Map(facts.map((fact) => [fact.id, fact])), [facts]);
  const runById = useMemo(() => new Map(runs.map((run) => [run.id, run])), [runs]);
  const sources = useMemo(() => {
    const ids = new Set<string>();
    for (const item of [...attention.open, ...attention.superseded, ...attention.resolved]) {
      ids.add(item.facts.id);
      if (item.rerun) ids.add(item.rerun.runId);
    }
    return [...ids].flatMap((id) => {
      const run = runById.get(id);
      return run ? [{ run, label: id, color: "" }] : [];
    });
  }, [attention, runById]);
  const series = useRunSeries(sources, sources.length > 0);
  const seriesOf = useMemo(() => new Map(series.runs.map((run) => [run.id, run])), [series.runs]);
  const headline = useMemo(() => headlineKey(series.runs), [series.runs]);

  if (facts.length === 0) {
    return (
      <div className={layout.page}>
        <NoRuns onOpenWorkflow={onOpenWorkflow} onRecordJob={onRecordJob} />
      </div>
    );
  }

  const markResolved = (items: readonly AttentionItem[], undo = false): void => {
    resolve.mutate({ runs: items.map((item) => item.facts.run), undo });
    setChecked(new Set());
  };
  const toggle = (id: string, on: boolean): void =>
    setChecked((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const total = segments.reduce((sum, segment) => sum + segment.count, 0);

  const attentionRow = (item: AttentionItem, mode: "open" | "resolved"): JSX.Element => {
    const { facts: fact, rerun } = item;
    const rerunFact = rerun ? factById.get(rerun.runId) : undefined;
    return (
      <li key={fact.id} className={styles.attentionRow}>
        {mode === "open" ? (
          <Checkbox
            className={styles.checkbox}
            aria-label={`Select ${fact.label}`}
            checked={checked.has(fact.id)}
            onChange={(_, data) => toggle(fact.id, Boolean(data.checked))}
          />
        ) : (
          <span />
        )}
        <div className={styles.attentionBody}>
          <span className={styles.title}>
            <StatusIcon status={fact.status} />
            <Link as="button" className={styles.runLink} onClick={() => onOpenRun(fact.id)}>
              {fact.label}
            </Link>
            {fact.jobId ? <span className={layout.job}>{fact.jobId}</span> : null}
          </span>
          <span className={styles.cause}>{attentionCause(fact, seriesOf.get(fact.id))}</span>
          {rerun ? (
            <span className={styles.rerun}>
              <StatusIcon status={rerun.status} />
              <Link as="button" onClick={() => onOpenRun(rerun.runId)}>
                Rerun {rerun.jobId}
              </Link>
              <ChevronRightRegular aria-hidden className={styles.chevron} />
              {rerunOutcome(rerunFact, rerun.status, seriesOf.get(rerun.runId), headline)}
            </span>
          ) : null}
          {mode === "resolved" && fact.run.resolution ? (
            <span className={styles.rerun}>{resolvedByLine(fact.run.resolution, now)}</span>
          ) : null}
        </div>
        <Button
          size="small"
          disabled={resolve.isPending}
          onClick={() => markResolved([item], mode === "resolved")}
        >
          {mode === "resolved" ? "Reopen" : "Mark resolved"}
        </Button>
      </li>
    );
  };

  const group = (title: string, items: readonly AttentionItem[]): JSX.Element | null => {
    if (items.length === 0) return null;
    const picked = items.filter((item) => checked.has(item.facts.id));
    const all = picked.length === items.length;
    const target = picked.length > 0 ? picked : items;
    return (
      <>
        <li className={mergeClasses(styles.attentionRow, styles.groupRow)}>
          <Checkbox
            className={styles.checkbox}
            aria-label={`Select all ${title}`}
            checked={all ? true : picked.length > 0 ? "mixed" : false}
            onChange={(_, data) =>
              setChecked((current) => {
                const next = new Set(current);
                for (const item of items) {
                  if (data.checked === true) next.add(item.facts.id);
                  else next.delete(item.facts.id);
                }
                return next;
              })
            }
          />
          <span className={styles.groupTitle}>{title}</span>
          {items.length > 1 ? (
            <Button size="small" disabled={resolve.isPending} onClick={() => markResolved(target)}>
              Mark {target.length} resolved
            </Button>
          ) : (
            <span />
          )}
        </li>
        {items.map((item) => attentionRow(item, "open"))}
      </>
    );
  };

  return (
    <div className={layout.page}>
      <div className={layout.stack}>
        <div className={styles.readouts}>
          {tiles.map((tile) => (
            <div key={tile.key} className={styles.readout}>
              <span className={layout.caption}>{tile.label}</span>
              <span className={styles.readoutValue}>
                {tile.at !== undefined ? formatRelative(tile.at, now) : tile.value}
              </span>
              <span className={layout.caption}>{tile.caption}</span>
            </div>
          ))}
        </div>

        <section className={layout.section} aria-label="Outcome">
          <h2 className={layout.heading}>
            Outcome
            <span className={layout.caption}>
              {total} {total === 1 ? "run" : "runs"}, by status
            </span>
          </h2>
          <div className={styles.bar}>
            {segments.map((segment) => (
              <Tooltip
                key={segment.status}
                content={`${statusWord(segment.status)} · ${segment.count} ${segment.count === 1 ? "run" : "runs"}: open them in Runs`}
                relationship="description"
              >
                <Button
                  appearance="transparent"
                  className={styles.segment}
                  style={{ flexGrow: segment.count, flexBasis: 0 }}
                  onClick={() => onOpenRuns({ status: segment.status })}
                >
                  <span className={layout.glyphCount}>
                    <StatusIcon status={segment.status} />
                    {segment.count}
                  </span>
                  <span
                    aria-hidden
                    className={mergeClasses(
                      styles.swatch,
                      segment.status === "stopped" && styles.stoppedSwatch,
                    )}
                    style={
                      segment.status === "stopped"
                        ? undefined
                        : { backgroundColor: statusColor(segment.status) }
                    }
                  />
                </Button>
              </Tooltip>
            ))}
          </div>
        </section>

        <section className={layout.section} aria-label="Needs attention">
          <div className={styles.groupLine}>
            <h2 className={layout.heading}>
              Needs attention
              <span className={layout.caption}>
                {attention.openCount} open
                {attention.resolved.length > 0 ? ` · ${attention.resolved.length} resolved` : ""}
              </span>
            </h2>
            <span />
            {attention.resolved.length > 0 ? (
              <Link as="button" onClick={() => setShowResolved((value) => !value)}>
                {showResolved ? "Hide resolved" : "Show resolved"}
              </Link>
            ) : (
              <span />
            )}
          </div>
          {attention.openCount === 0 && !showResolved ? (
            <span className={layout.caption}>Nothing needs attention.</span>
          ) : (
            <ul className={layout.list}>
              {attention.open.map((item) => attentionRow(item, "open"))}
              {group(`${attention.superseded.length} superseded by a rerun`, attention.superseded)}
              {showResolved
                ? attention.resolved.map((item) => attentionRow(item, "resolved"))
                : null}
            </ul>
          )}
        </section>

        <div className={styles.columns}>
          <section className={layout.section} aria-label="Run groups">
            <div className={styles.groupLine}>
              <h2 className={layout.heading}>
                Run groups <span className={layout.caption}>by kind</span>
              </h2>
              <span />
              <Link as="button" onClick={() => onOpenRuns({ group: "kind" })}>
                Group Runs by kind
              </Link>
            </div>
            <ul className={layout.list}>
              {groups.map((entry) => (
                <li key={entry.kind} className={mergeClasses(layout.row, styles.groupLine)}>
                  <span className={layout.label}>
                    {entry.kind} <span className={layout.caption}>{entry.count}</span>
                  </span>
                  <StatusCounts segments={entry.statuses} className={styles.statusCol} />
                  <span className={mergeClasses(layout.caption, styles.right)}>
                    {entry.at !== null ? formatRelative(entry.at, now) : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className={layout.section} aria-label="Recent runs">
            <div className={styles.groupLine}>
              <h2 className={layout.heading}>Recent runs</h2>
              <span />
              <Link as="button" onClick={() => onOpenRuns()}>
                All {facts.length} in Runs
              </Link>
            </div>
            <ul className={layout.list}>
              {recent.map((fact) => (
                <li key={fact.id} className={mergeClasses(layout.row, styles.recentLine)}>
                  <StatusIcon status={fact.status} />
                  <span className={layout.label}>
                    <Link as="button" className={styles.runLink} onClick={() => onOpenRun(fact.id)}>
                      <span className={layout.label}>{fact.label}</span>
                    </Link>{" "}
                    {fact.jobId ? <span className={layout.job}>{fact.jobId}</span> : null}
                  </span>
                  <span className={mergeClasses(layout.caption, styles.right)}>
                    {formatDuration(fact.seconds)}
                  </span>
                  <span className={mergeClasses(layout.caption, styles.right)}>
                    {fact.finished !== null ? formatRelative(fact.finished, now) : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
