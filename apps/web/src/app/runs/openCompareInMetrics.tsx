/**
 * STUB until feat/ui-redesign-exp lands. That branch owns Compare (owner
 * decision 3: a mode of an experiment's Metrics tab) and exports
 * `openCompareInMetrics(experimentRef, runIds)` plus the selection bar
 * (`SelectionActions` with `experimentName` / `showScope`). This file copies
 * the same signatures so the workspace Runs page works now; on merge, delete
 * it and render `SelectionActions` with `showScope` in RunsPage.
 *
 * The compared set lives in the URL (`…/metrics?compare=id1,id2`). A
 * comparison never spans experiments; a selection that does is refused with
 * the reason, shown beside the disabled button and as its tooltip.
 */
import { Button, Link, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import { InfoRegular } from "@fluentui/react-icons";
import { type JSX, useCallback } from "react";
import { type NavigateFunction, useNavigate } from "react-router-dom";
import { experimentPath } from "@/app/entities/paths";
import { buildRunLabel } from "@/lib/format";

/** Which experiment's Metrics a comparison opens in. */
export interface ExperimentRef {
  projectId: string;
  experimentId: string;
}

/** The Metrics URL of a comparison: `…/experiments/e/metrics?compare=r1,r2`. */
export const compareInMetricsPath = (ref: ExperimentRef, runIds: readonly string[]): string => {
  const base = `${experimentPath(ref.projectId, ref.experimentId)}/metrics`;
  const ids = [...new Set(runIds.filter(Boolean))];
  return ids.length > 0 ? `${base}?${new URLSearchParams({ compare: ids.join(",") })}` : base;
};

/** Open `ref`'s Metrics tab comparing `runIds`, with a router `navigate`. */
export const openCompareInMetrics = (
  navigate: NavigateFunction,
  ref: ExperimentRef,
  runIds: readonly string[],
): void => {
  void navigate(compareInMetricsPath(ref, runIds));
};

/** `openCompareInMetrics(experimentRef, runIds)` bound to the router. */
export const useOpenCompareInMetrics = (): ((
  ref: ExperimentRef,
  runIds: readonly string[],
) => void) => {
  const navigate = useNavigate();
  return useCallback(
    (ref: ExperimentRef, runIds: readonly string[]) => openCompareInMetrics(navigate, ref, runIds),
    [navigate],
  );
};

/** As much of a selected run as the check needs. */
export interface ComparableRun {
  id: string;
  projectId: string;
  experimentId: string;
  parameters?: Readonly<Record<string, unknown>> | null;
  name?: string;
}

export type CompareCheck =
  | { ok: true; ref: ExperimentRef; runIds: string[] }
  | { ok: false; reason: string };

const runWords = (run: ComparableRun): string => {
  const { label, jobId } = buildRunLabel(run.parameters, run.name ?? run.id);
  return jobId ? `${label} ${jobId}` : label;
};

const listed = (parts: readonly string[]): string =>
  parts.length <= 1
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/** At least two runs, all of one experiment; else the reason. */
export const checkCompareSelection = (
  runs: readonly ComparableRun[],
  experimentName: (experimentId: string) => string,
): CompareCheck => {
  if (runs.length < 2) return { ok: false, reason: "Tick at least two runs to compare them." };
  const first = new Map<string, ComparableRun>();
  for (const run of runs) if (!first.has(run.experimentId)) first.set(run.experimentId, run);
  if (first.size > 1) {
    const spans = [...first.values()].map(
      (run) => `${experimentName(run.experimentId)} (${runWords(run)})`,
    );
    return {
      ok: false,
      reason: `Compare overlays runs in one experiment's Metrics. The selection spans ${listed(spans)}. Keep runs from one experiment.`,
    };
  }
  const only = runs[0] as ComparableRun;
  return {
    ok: true,
    ref: { projectId: only.projectId, experimentId: only.experimentId },
    runIds: runs.map((run) => run.id),
  };
};

const useStyles = makeStyles({
  bar: {
    display: "flex",
    flexWrap: "wrap",
    flex: "1",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXS,
    minWidth: "0",
  },
  count: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  reason: {
    display: "flex",
    flexBasis: "100%",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  reasonIcon: { flexShrink: "0", width: "16px", height: "16px" },
  note: {
    marginInlineStart: "auto",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
});

/** "3 selected · Compare 3 in Metrics · Clear selection", the scope note or the refusal. */
export const CompareSelectionBar = ({
  runs,
  experimentName,
  onClear,
}: {
  runs: readonly ComparableRun[];
  experimentName: (experimentId: string) => string;
  onClear: () => void;
}): JSX.Element => {
  const styles = useStyles();
  const openCompare = useOpenCompareInMetrics();
  const check = checkCompareSelection(runs, experimentName);
  const label = `Compare ${runs.length} in Metrics`;
  return (
    <div className={styles.bar}>
      <span className={styles.count}>{runs.length} selected</span>
      {check.ok ? (
        <Button
          appearance="primary"
          size="small"
          onClick={() => openCompare(check.ref, check.runIds)}
        >
          {label}
        </Button>
      ) : (
        <Tooltip content={check.reason} relationship="description">
          <Button appearance="primary" size="small" disabledFocusable>
            {label}
          </Button>
        </Tooltip>
      )}
      <Link as="button" onClick={onClear}>
        Clear selection
      </Link>
      {check.ok ? (
        <span className={styles.note}>
          {runs.length === 2 ? "Both" : `All ${runs.length}`} from{" "}
          {experimentName(check.ref.experimentId)}; Compare opens its Metrics tab
        </span>
      ) : null}
      {!check.ok && runs.length > 1 ? (
        <span className={styles.reason}>
          <InfoRegular aria-hidden className={styles.reasonIcon} />
          {check.reason}
        </span>
      ) : null}
    </div>
  );
};
