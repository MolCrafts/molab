import { ArrowClockwiseRegular } from "@fluentui/react-icons";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { FailureMessage } from "@/components/FailureMessage";
/**
 * Compare (Figma L05-4 … L05-7): an editor tab with views Table · Chart | MolPlot.
 * Table: runs as columns — the first is the baseline until another header is
 * pinned — parameters and results as rows, a value that differs from the
 * baseline in the diff colour, identical parameter rows hidden until asked.
 * Chart: one result across the runs. MolPlot: the runs' metric series (the
 * matrix that reads metric files). A column header's ⋯ sets the baseline,
 * opens the run or removes it from the set.
 */

import {
  Button,
  Link,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowSyncRegular,
  BranchCompareRegular,
  MoreHorizontalRegular,
  PinRegular,
} from "@fluentui/react-icons";
import { type JSX, useEffect, useMemo, useState } from "react";
import { CompareBarsChart, EntityPage } from "@/app/components/entity";
import { resultTableLayout } from "@/app/components/entity/resultTableLayout";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import type { NavigationLandingProps } from "@/app/navigation/sections";
import { usePreview } from "@/app/preview/PreviewContext";
import { chartGroupOf, statusWord } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { CompareTable } from "./CompareTable";
import { type CompareRow, parameterRows, resultRows } from "./compareModel";
import { ExpandIncompleteError, expandToRuns } from "./expandToRuns";
import { MetricDetailDialog } from "./MetricDetailDialog";
import { itemKey, refKey } from "./types";
import { type ComparedRun, useComparedRuns } from "./useComparedRuns";
import { useCompareMetrics } from "./useCompareMetrics";
import { useCompareSet } from "./useCompareSet";

const useLayoutStyles = makeStyles({
  icon: workbenchLayout.compactIcon,
  th: {
    position: "sticky",
    left: "0",
    height: "32px",
    backgroundColor: tokens.colorNeutralBackground1,
    paddingTop: tokens.spacingVerticalM,
    textAlign: "left",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground2,
  },
  tr: {
    height: "1.75rem",
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  rowsTh: {
    position: "sticky",
    left: "0",
    zIndex: "1",
    minWidth: "16ch",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    backgroundColor: tokens.colorNeutralBackground1,
    paddingRight: tokens.spacingHorizontalL,
    textAlign: "left",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground2,
  },
  td: {
    whiteSpace: "nowrap",
    minWidth: "12rem",
  },
  rowsTd: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
  },
  rowsTd2: {
    backgroundColor: tokens.colorBrandBackground2,
  },
  rowsTd3: {
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  rowsTd4: {
    color: tokens.colorNeutralForeground1,
  },
  scrollArea: {
    height: "100%",
    minHeight: "0",
    overflow: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
  },
  comparedRuns: {
    ...resultTableLayout.table,
    width: "auto",
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  tableViewTr: {
    height: "2.5rem",
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  tableViewTh: {
    position: "sticky",
    left: "0",
    zIndex: "1",
    minWidth: "16ch",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  tableViewTh2: {
    paddingInline: tokens.spacingHorizontalS,
    textAlign: "left",
    fontWeight: tokens.fontWeightRegular,
  },
  runHeading: {
    display: "grid",
    gridTemplateColumns: "1fr auto",
    alignItems: "center",
    gap: tokens.spacingVerticalXS,
    paddingBlock: tokens.spacingVerticalS,
  },
  identifier: { fontFamily: tokens.fontFamilyMonospace },
  runName: {
    gridColumn: "1 / -1",
    justifySelf: "start",
    maxWidth: "28ch",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    textAlign: "left",
  },
  badgeLine: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  menuPopover: {
    width: "208px",
  },
  tableViewIcon: {
    width: "12px",
    height: "12px",
  },
  tableViewTd: {
    position: "sticky",
    left: "0",
    height: "24px",
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  text: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalM,
  },
  h2: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  result: {
    marginLeft: "auto",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    padding: tokens.spacingHorizontalXXS,
  },
  chartViewIdentifier: {
    height: "24px",
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
  },
  chartViewText: {
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
  },
  content: {
    maxWidth: "56rem",
  },
  comparePaneIcon2: {
    width: "1rem",
    height: "1rem",
  },
  menuItem: {
    color: tokens.colorStatusDangerForeground1,
    "&:focus": {
      color: tokens.colorStatusDangerForeground1,
    },
  },
  comparePaneColumn: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

const Rows = ({
  runs,
  title,
  rows,
  baseline,
}: {
  title: string;
  runs: readonly ComparedRun[];
  rows: readonly CompareRow[];
  baseline: number;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <>
      <TableRow>
        <TableHeaderCell
          colSpan={1 + (rows[0]?.values.length ?? 0)}
          scope="colgroup"
          className={layoutStyles.th}
        >
          {title}
        </TableHeaderCell>
      </TableRow>
      {rows.map((row) => (
        <TableRow key={row.key} className={layoutStyles.tr}>
          <TableHeaderCell scope="row" className={layoutStyles.rowsTh}>
            {row.key}
          </TableHeaderCell>
          {row.values.map((value, index) => (
            <TableCell
              key={runs[index]?.key}
              className={mergeClasses(
                layoutStyles.td,
                layoutStyles.rowsTd,
                index === baseline && layoutStyles.rowsTd2,
                row.differs[index] ? layoutStyles.rowsTd3 : layoutStyles.rowsTd4,
              )}
              title={value}
            >
              {value}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
};

const TableView = ({
  runs,
  baseline,
  onBaseline,
  onOpen,
  onRemove,
  canRemove,
}: {
  runs: readonly ComparedRun[];
  baseline: number;
  onBaseline: (index: number) => void;
  onOpen: (run: ComparedRun) => void;
  onRemove: (run: ComparedRun) => void;
  canRemove: (run: ComparedRun) => boolean;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [showIdentical, setShowIdentical] = useState(false);
  const params = parameterRows(runs, baseline);
  const results = resultRows(runs, baseline);
  const identical = params.filter((row) => row.identical).length;
  const differ = params.length - identical;
  const shown = showIdentical ? params : params.filter((row) => !row.identical);
  return (
    <div className={layoutStyles.scrollArea}>
      <Table aria-label="Compared runs" className={layoutStyles.comparedRuns}>
        <TableHeader>
          <TableRow className={layoutStyles.tableViewTr}>
            <TableHeaderCell scope="col" className={layoutStyles.tableViewTh} />
            {runs.map((run, index) => (
              <TableHeaderCell
                key={run.key}
                scope="col"
                className={mergeClasses(
                  layoutStyles.td,
                  layoutStyles.tableViewTh2,
                  index === baseline && layoutStyles.rowsTd2,
                )}
              >
                <div className={layoutStyles.runHeading}>
                  <Link
                    appearance="subtle"
                    as="button"
                    onClick={() => onOpen(run)}
                    title={run.title}
                    className={layoutStyles.runName}
                  >
                    {run.title}
                  </Link>
                  <span className={layoutStyles.badgeLine}>
                    <StatusIcon status={run.status} />
                    <span className={layoutStyles.identifier}>{run.entry.ref.runId}</span>
                    {index === baseline && (
                      <>
                        <PinRegular aria-hidden className={layoutStyles.tableViewIcon} /> baseline
                      </>
                    )}
                  </span>
                  <Menu>
                    <Tooltip content={`${run.title} actions`} relationship="label">
                      <MenuTrigger disableButtonEnhancement>
                        <Button
                          appearance="subtle"
                          size="small"
                          aria-label={`${run.title} actions`}
                          icon={<MoreHorizontalRegular aria-hidden className={layoutStyles.icon} />}
                        />
                      </MenuTrigger>
                    </Tooltip>
                    <MenuPopover className={layoutStyles.menuPopover}>
                      <MenuList>
                        <MenuItem disabled={index === baseline} onClick={() => onBaseline(index)}>
                          Set as baseline
                        </MenuItem>
                        <MenuItem onClick={() => onOpen(run)}>Open run</MenuItem>
                        <MenuDivider />
                        <MenuItem disabled={!canRemove(run)} onClick={() => onRemove(run)}>
                          {canRemove(run) ? "Remove from compare" : "Added with its experiment"}
                        </MenuItem>
                      </MenuList>
                    </MenuPopover>
                  </Menu>
                </div>
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <Rows
            runs={runs}
            title={`Parameters · ${differ} differ${identical && !showIdentical ? ` · ${identical} identical hidden` : ""}`}
            rows={shown}
            baseline={baseline}
          />
          {identical > 0 ? (
            <TableRow>
              <TableCell colSpan={1 + runs.length} className={layoutStyles.tableViewTd}>
                <Button
                  appearance="transparent"
                  type="button"
                  onClick={() => setShowIdentical((value) => !value)}
                  className={layoutStyles.caption}
                >
                  {showIdentical ? "Hide identical" : `Show ${identical} identical`}
                </Button>
              </TableCell>
            </TableRow>
          ) : null}
          <Rows runs={runs} title="Results" rows={results} baseline={baseline} />
        </TableBody>
      </Table>
    </div>
  );
};

const ChartView = ({
  runs,
  baseline,
  onPreview,
}: {
  runs: readonly ComparedRun[];
  baseline: number;
  onPreview: (run: ComparedRun) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const rows = resultRows(runs, baseline).filter((row) =>
    row.raw.some((value) => typeof value === "number"),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const row = rows.find((candidate) => candidate.key === picked) ?? rows[0];
  if (!row) {
    return <p className={layoutStyles.text}>No numeric result to chart yet.</p>;
  }
  const base = row.raw[baseline];
  return (
    <div className={layoutStyles.scrollArea}>
      <header className={layoutStyles.header}>
        <h2 className={layoutStyles.h2}>{row.key}</h2>
        <fieldset aria-label="Result" className={layoutStyles.result}>
          {rows.map((candidate) => (
            <Button
              appearance="transparent"
              key={candidate.key}
              type="button"
              aria-pressed={candidate.key === row.key}
              onClick={() => setPicked(candidate.key)}
              className={mergeClasses(
                layoutStyles.chartViewIdentifier,
                candidate.key === row.key && layoutStyles.chartViewText,
              )}
            >
              {candidate.key}
            </Button>
          ))}
        </fieldset>
      </header>
      <div className={layoutStyles.content}>
        <CompareBarsChart
          label={`${row.key} of each compared run`}
          baseline={typeof base === "number" ? base : null}
          bars={runs.map((run, index) => {
            const value = row.raw[index];
            return {
              key: run.key,
              label: `${run.entry.ref.runId}${index === baseline ? " (baseline)" : ""}`,
              value: typeof value === "number" ? value : null,
              printed:
                typeof value === "number"
                  ? (row.values[index] ?? "")
                  : `no result · ${statusWord(run.status).toLowerCase()}`,
              status: chartGroupOf(run.status),
              tip: `${run.title} · ${row.values[index]}`,
            };
          })}
          onPick={(key) => {
            const run = runs.find((candidate) => candidate.key === key);
            if (run) onPreview(run);
          }}
        />
      </div>
    </div>
  );
};

export const ComparePane = ({ snapshot, onRefresh }: NavigationLandingProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const navigate = useNavigate();
  const set = useCompareSet();
  const preview = usePreview();
  const [view, setView] = useState("table");
  const [baselineKey, setBaselineKey] = useState<string | null>(null);
  const [openMetric, setOpenMetric] = useState<string | null>(null);
  const metrics = useCompareMetrics();

  const expanded = useMemo(() => {
    try {
      return { selected: expandToRuns(set.entries, snapshot), error: null as string | null };
    } catch (error) {
      return {
        selected: [],
        error:
          error instanceof ExpandIncompleteError || error instanceof Error
            ? error.message
            : "Could not expand the selection.",
      };
    }
  }, [set.entries, snapshot]);
  const { runs } = useComparedRuns(expanded.selected);
  const baseline = Math.max(
    0,
    runs.findIndex((run) => run.key === baselineKey),
  );

  // Metric files are read only when the MolPlot view is asked for.
  const scan = metrics.scan;
  useEffect(() => {
    if (view !== "molplot" || expanded.selected.length === 0) return;
    scan(expanded.selected, (entry) => refKey(entry.ref));
  }, [view, expanded.selected, scan]);

  const target = (run: ComparedRun) => ({
    kind: "run" as const,
    runId: run.entry.ref.runId,
    projectId: run.entry.ref.projectId,
    experimentId: run.entry.ref.experimentId,
    workspaceKey: run.entry.ref.workspaceKey,
    label: run.title,
  });
  const runItemKey = (run: ComparedRun): string => itemKey({ kind: "run", ...run.entry.ref });

  if (set.count === 0 || runs.length === 0) {
    return (
      <EntityPage
        icon={BranchCompareRegular}
        title="Compare"
        actions={
          expanded.error && (
            <Tooltip content="Refresh runs" relationship="label">
              <Button
                aria-label="Refresh runs"
                appearance="subtle"
                icon={<ArrowClockwiseRegular />}
                onClick={onRefresh}
              />
            </Tooltip>
          )
        }
      >
        {expanded.error ? (
          <FailureMessage title="Could not open the selected runs">{expanded.error}</FailureMessage>
        ) : (
          <EmptyState
            title="Nothing to compare"
            action={<Button onClick={() => navigate("/runs")}>Select runs</Button>}
          />
        )}
      </EntityPage>
    );
  }

  return (
    <>
      <EntityPage
        icon={BranchCompareRegular}
        title={`Compare · ${runs.length} runs`}
        actions={
          <Menu>
            <Tooltip content="More actions" relationship="label">
              <MenuTrigger disableButtonEnhancement>
                <Button
                  appearance="subtle"
                  size="small"
                  aria-label="More actions"
                  icon={
                    <MoreHorizontalRegular aria-hidden className={layoutStyles.comparePaneIcon2} />
                  }
                />
              </MenuTrigger>
            </Tooltip>
            <MenuPopover className={layoutStyles.menuPopover}>
              <MenuList>
                <MenuItem
                  disabled={view !== "molplot" || metrics.loading}
                  onClick={() => scan(expanded.selected, (entry) => refKey(entry.ref))}
                >
                  <ArrowSyncRegular aria-hidden className={layoutStyles.icon} /> Read metrics again
                </MenuItem>
                <MenuDivider />
                <MenuItem className={layoutStyles.menuItem} onClick={set.clear}>
                  Clear the compare set
                </MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        }
        activeTab={view}
        onActiveTabChange={setView}
        tabs={[
          {
            value: "table",
            label: "Table",
            content: (
              <TableView
                runs={runs}
                baseline={baseline}
                onBaseline={(index) => setBaselineKey(runs[index]?.key ?? null)}
                onOpen={(run) => preview.preview(target(run))}
                onRemove={(run) => set.remove(runItemKey(run))}
                canRemove={(run) => set.keys.has(runItemKey(run))}
              />
            ),
          },
          {
            value: "chart",
            label: "Chart",
            content: (
              <ChartView
                runs={runs}
                baseline={baseline}
                onPreview={(run) => preview.preview(target(run))}
              />
            ),
          },
          {
            value: "molplot",
            dividerBefore: true,
            label: "MolPlot",
            content: (
              <div className={layoutStyles.comparePaneColumn}>
                <CompareTable
                  entries={expanded.selected}
                  perRunAll={metrics.perRunAll}
                  scanned={metrics.scanned}
                  onOpenMetric={setOpenMetric}
                />
                {metrics.error || metrics.failures.length > 0 ? (
                  <FailureMessage title="Could not read the run metrics">
                    {[metrics.error, ...metrics.failures].filter(Boolean).join(" · ")}
                  </FailureMessage>
                ) : null}
              </div>
            ),
          },
        ]}
      />
      <MetricDetailDialog
        metricKey={openMetric}
        entries={expanded.selected}
        perRunAll={metrics.perRunAll}
        onClose={() => setOpenMetric(null)}
      />
    </>
  );
};
