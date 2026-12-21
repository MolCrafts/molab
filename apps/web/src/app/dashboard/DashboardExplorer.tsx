/**
 * The Dashboard side bar is the triage list (Figma L01-1, L01-3, decision 2):
 * Needs attention (latest attempt failed or interrupted), Active (running,
 * then queued) and Finished · 24h (folded). Each row names the run and its experiment, with the recorded failure when available. A click opens an italic preview tab; ↵ or a double click
 * pins it. These lists replace the Dashboard's old Attention and Timeline
 * views and its project list (the Projects section has the projects).
 */
import { Button, makeStyles, mergeClasses, Tooltip, tokens } from "@fluentui/react-components";
import { ArrowSyncRegular, ChevronDownRegular, ChevronRightRegular } from "@fluentui/react-icons";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { dashboardLists } from "@/app/dashboard/dashboardLists";
import { isInventoryBlocked } from "@/app/dashboard/dashboardModel";
import type { NavigationExplorerProps } from "@/app/navigation/sections";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { runFailureReason, runPresentationStatus } from "@/app/runs/projections";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { useWorkspaceRuns } from "@/app/runs/useWorkspaceRuns";
import { LeftExplorer } from "@/components/layout/ExplorerShell";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  list: { margin: 0, padding: 0, listStyleType: "none" },
  row: {
    display: "flex",
    width: "100%",
    paddingBlock: tokens.spacingVerticalXS,
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    paddingInline: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  chevron: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  detail: {
    flex: "1",
    textAlign: "left",
  },
  sectionDetail: {
    minWidth: ui.glyph.regular,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: tokens.spacingHorizontalXS,
    textAlign: "center",
    fontVariantNumeric: "tabular-nums",
  },
  caption: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runListRow: {
    maxWidth: "none",
    display: "flex",
    width: "100%",
    paddingBlock: tokens.spacingVerticalXS,
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalM,
    paddingLeft: tokens.spacingHorizontalS,
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  button: {
    backgroundColor: tokens.colorBrandBackground2,
  },
  names: {
    flex: 1,
    display: "grid",
    minWidth: 0,
    whiteSpace: "nowrap",
    fontWeight: tokens.fontWeightRegular,
  },
  identifier: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontFamily: tokens.fontFamilyBase,
    color: tokens.colorNeutralForeground1,
  },
  context: {
    lineHeight: tokens.lineHeightBase200,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
  },
  leftExplorer: {
    paddingBlock: tokens.spacingVerticalXS,
  },
});

/** Rows a list shows before “n more” opens the rest in Runs. */
export const LIST_LIMIT = ui.list.regular;

const targetOf = (run: WorkspaceRunRow): PreviewTarget => ({
  kind: "run",
  runId: run.id,
  projectId: run.projectId,
  experimentId: run.experimentId,
  workspaceKey: run.workspaceKey,
  label: runLabel(run),
});

const Section = ({
  title,
  count,
  defaultOpen = true,
  children,
}: {
  title: string;
  count: number;
  defaultOpen?: boolean;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronDownRegular : ChevronRightRegular;
  return (
    <section aria-label={title}>
      <Button
        appearance="transparent"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={layoutStyles.row}
      >
        <Chevron aria-hidden className={layoutStyles.chevron} />
        <span className={layoutStyles.detail}>{title}</span>
        {count > 0 ? <span className={layoutStyles.sectionDetail}>{count}</span> : null}
      </Button>
      {open ? children : null}
    </section>
  );
};

/** One list of runs. Row height is the constitution list row. Shared with the phone Overview. */
export const RunList = ({
  runs,
  more,
  empty,
}: {
  runs: readonly WorkspaceRunRow[];
  more: string;
  empty: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const preview = usePreview();
  if (runs.length === 0) {
    return <p className={layoutStyles.caption}>{empty}</p>;
  }
  const shown = runs.slice(0, LIST_LIMIT);
  return (
    <ul className={layoutStyles.list}>
      {shown.map((run) => {
        const reason = runFailureReason(run);
        const target = targetOf(run);
        const selected = preview.isPreviewed(target);
        return (
          <li key={`${run.workspaceKey}:${run.id}`}>
            <Tooltip
              relationship="description"
              content={[runLabel(run), run.experimentName, reason].filter(Boolean).join(" · ")}
            >
              <Button
                appearance="transparent"
                type="button"
                aria-current={selected ? "true" : undefined}
                className={mergeClasses(
                  layoutStyles.runListRow,
                  selected ? layoutStyles.button : "",
                )}
                onClick={(event) =>
                  event.metaKey || event.ctrlKey
                    ? preview.open(target, { background: true })
                    : preview.reveal(target)
                }
                onDoubleClick={() => preview.open(target)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    preview.open(target);
                  }
                }}
              >
                <StatusIcon status={runPresentationStatus(run)} />
                <span className={layoutStyles.names}>
                  <span className={layoutStyles.identifier}>{runLabel(run)}</span>
                  <span className={layoutStyles.context}>{run.experimentName}</span>
                </span>
              </Button>
            </Tooltip>
          </li>
        );
      })}
      {runs.length > shown.length ? (
        <li className={layoutStyles.caption}>
          +{runs.length - shown.length} {more}
        </li>
      ) : null}
    </ul>
  );
};

export const DashboardExplorer = ({
  snapshot,
  onRefresh,
}: NavigationExplorerProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { rows, refresh, loading, error, unreachable } = useWorkspaceRuns();
  const lists = useMemo(() => dashboardLists(rows), [rows]);

  const actions = (
    <Tooltip content="Sync now" relationship="label">
      <Button
        disabled={loading}
        onClick={() => {
          refresh();
          onRefresh();
        }}
        appearance="subtle"
        size="small"
        aria-label="Sync now"
        icon={<ArrowSyncRegular className={layoutStyles.chevron} />}
      />
    </Tooltip>
  );

  const hasInventory =
    rows.length > 0 ||
    (!loading &&
      !isInventoryBlocked(snapshot, {
        runsError: error,
        unreachableKeys: unreachable,
      }));

  return (
    <LeftExplorer title="Dashboard" actions={actions} bodyClassName={layoutStyles.leftExplorer}>
      {hasInventory && (
        <>
          <Section title="Needs attention" count={lists.attention.length}>
            <RunList
              runs={lists.attention}
              more="more in Runs"
              empty="Nothing needs you. Failed and cancelled runs show up here."
            />
          </Section>
          <Section title="Active" count={lists.active.length}>
            <RunList
              runs={lists.active}
              more="more in Runs"
              empty="Nothing is running. Start a run from an experiment."
            />
          </Section>
          <Section title="Finished · 24h" count={lists.finished.length} defaultOpen={false}>
            <RunList
              runs={lists.finished}
              more="more in Runs"
              empty="Nothing finished in the last 24 hours."
            />
          </Section>
        </>
      )}
    </LeftExplorer>
  );
};
