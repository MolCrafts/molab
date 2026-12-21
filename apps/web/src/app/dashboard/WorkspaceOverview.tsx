/**
 * The workspace Overview (Figma L01-1, L01-2, L01-4, L01-6, L01-7): the L02
 * project Overview one level up. A verdict over every run of the workspace —
 * whose counts open Runs filtered to them — and one line naming the projects
 * the runs needing attention sit in; the three gauges; Activity (started above,
 * finished below); then Outcome by project, Backends and Duration by project.
 * Dragging over Activity, or picking a backend, narrows the whole page; a strip
 * says so and clears it. Lists of runs live in the side bar, not here.
 */
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Button,
  makeStyles,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DismissRegular, FilterRegular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GaugeSection, MixChart, OverviewCanvas, StatusGlyphLegend } from "@/app/components/entity";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { RunList } from "@/app/dashboard/DashboardExplorer";
import { dashboardLists } from "@/app/dashboard/dashboardLists";
import {
  ActivityPanel,
  backendGroups,
  DurationsBy,
  EmptyLine,
} from "@/app/dashboard/dashboardWidgets";
import {
  applyOverviewFilter,
  isFiltered,
  NO_FILTER,
  type OverviewFilter,
} from "@/app/dashboard/overviewFilter";
import { Gauges, Verdict } from "@/app/dashboard/scopeGauges";
import {
  type NamedGroup,
  outcomeByGroup,
  PROJECTS,
  scopeRunsOf,
  scopeVerdict,
} from "@/app/renderers/scopeStory";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  overviewFilter: {
    display: "flex",
    height: ui.row.small,
    minWidth: "0",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorBrandBackground2,
    paddingInline: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    color: tokens.colorNeutralForeground2,
  },
  label: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  b: {
    fontVariantNumeric: "tabular-nums",
  },
  clearFilter: {
    marginLeft: "auto",
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  needsAttention: {
    marginInline: `calc(-1 * ${tokens.spacingHorizontalL})`,
    borderBlockStyle: "solid",
    borderBlockWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    [ui.media.regular]: {
      display: "none",
    },
  },
  h3: {
    paddingInline: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground2,
  },
  grid: {
    display: "grid",
    minWidth: "0",
    columnGap: ui.row.spacious,
    rowGap: tokens.spacingVerticalXXXL,
    [ui.media.large]: {
      gridTemplateColumns: "minmax(0,3fr) minmax(0,2fr)",
    },
  },
  statusGlyphLegend: {
    paddingTop: tokens.spacingVerticalL,
  },
});

const RUN_WORDING = { unit: ["run", "runs"] } as const;
const ATTEMPT_WORDING = { unit: ["attempt", "attempts"] } as const;

export interface WorkspaceOverviewProps {
  rows: readonly WorkspaceRunRow[];
  projects: readonly NamedGroup[];
  /** The inventory is a truncated page, or part of it failed to load. */
  partial: boolean;
  inventoryBlocked: boolean;
  onOpenRuns: (filter?: string) => void;
  onPreviewProject: (projectId: string) => void;
  onNewProject: () => void;
}

const pad2 = (value: number): string => value.toString().padStart(2, "0");
const clock = (ms: number): string => {
  const date = new Date(ms);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
};

/** “Showing 9 of 21 runs · ran 15:00–18:00 · on molq ✕”: a run counts when an attempt was alive in the window. */
const FilterStrip = ({
  filter,
  shown,
  total,
  onClear,
}: {
  filter: OverviewFilter;
  shown: number;
  total: number;
  onClear: () => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div role="status" aria-label="Overview filter" className={layoutStyles.overviewFilter}>
      <FilterRegular aria-hidden className={layoutStyles.icon} />
      <span className={layoutStyles.label}>
        Showing <b className={layoutStyles.b}>{shown}</b> of {total} runs
        {filter.window ? ` · ran ${clock(filter.window[0])}–${clock(filter.window[1])}` : ""}
        {filter.backend ? ` · on ${filter.backend}` : ""}
      </span>
      <Tooltip content="Clear filter" relationship="label">
        <Button
          className={layoutStyles.clearFilter}
          onClick={onClear}
          appearance="subtle"
          size="small"
          aria-label="Clear filter"
          icon={<DismissRegular aria-hidden />}
        />
      </Tooltip>
    </div>
  );
};

export const WorkspaceOverview = ({
  rows,
  projects,
  partial,
  inventoryBlocked,
  onOpenRuns,
  onPreviewProject,
  onNewProject,
}: WorkspaceOverviewProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<OverviewFilter>(NO_FILTER);
  // Activity keeps its whole window as context for the brush; the backend pick narrows it.
  const byBackend = useMemo(
    () => applyOverviewFilter(rows, { window: null, backend: filter.backend }),
    [rows, filter.backend],
  );
  const scoped = useMemo(() => applyOverviewFilter(rows, filter), [rows, filter]);
  // Backends are counted before the backend pick, so the picked bar stays among its peers.
  const backends = useMemo(
    () => backendGroups(applyOverviewFilter(rows, { window: filter.window, backend: null })),
    [rows, filter.window],
  );
  const runs = useMemo(() => scopeRunsOf(scoped, "project"), [scoped]);
  const verdict = useMemo(() => {
    const told = scopeVerdict(runs, projects, PROJECTS);
    return partial ? { ...told, subject: `${told.subject} (partial)` } : told;
  }, [runs, projects, partial]);
  const groups = useMemo(() => outcomeByGroup(runs, projects), [runs, projects]);
  const attention = useMemo(() => dashboardLists(rows).attention, [rows]);

  const nothingRan = rows.length === 0;
  return (
    <div className={layoutStyles.column}>
      {isFiltered(filter) ? (
        <FilterStrip
          filter={filter}
          shown={scoped.length}
          total={rows.length}
          onClear={() => setFilter(NO_FILTER)}
        />
      ) : null}
      <OverviewCanvas>
        {!nothingRan && <Verdict verdict={verdict} onOpenRuns={onOpenRuns} />}
        {/* Phones have no side bar on screen: its first list sits under the verdict (L01-8). */}
        {attention.length > 0 ? (
          <section aria-label="Needs attention" className={layoutStyles.needsAttention}>
            <h3 className={layoutStyles.h3}>Needs attention · {attention.length}</h3>
            <RunList runs={attention} more="more in Runs" empty="" />
          </section>
        ) : null}
        {nothingRan ? (
          <EmptyState
            title={projects.length ? "No runs yet" : "Create your first project"}
            action={
              <Button
                appearance="primary"
                onClick={projects.length ? () => navigate("/projects") : onNewProject}
              >
                {projects.length ? "Open projects" : "New project"}
              </Button>
            }
          />
        ) : (
          <>
            <Gauges
              runs={runs}
              rows={scoped}
              partial={partial}
              onOpenRuns={onOpenRuns}
              label="Workspace gauges"
            />
            <ActivityPanel
              rows={byBackend}
              inventoryBlocked={inventoryBlocked}
              selection={filter.window}
              onSelect={(window) => setFilter((current) => ({ ...current, window }))}
            />
            <Accordion collapsible>
              <AccordionItem value="breakdown">
                <AccordionHeader>Project and backend breakdown</AccordionHeader>
                <AccordionPanel>
                  <div className={layoutStyles.grid}>
                    <GaugeSection title="Outcome by project" readout="latest attempt of each run">
                      {groups.length === 0 ? (
                        <EmptyLine>No runs in this view.</EmptyLine>
                      ) : (
                        <>
                          <MixChart
                            groups={groups}
                            label="Outcome by project"
                            onPick={onPreviewProject}
                            wording={RUN_WORDING}
                          />
                          <StatusGlyphLegend className={layoutStyles.statusGlyphLegend} />
                        </>
                      )}
                    </GaugeSection>
                    <GaugeSection title="Backends" readout="attempts · a bar narrows the page">
                      {backends.length === 0 ? (
                        <EmptyLine>No executor recorded yet.</EmptyLine>
                      ) : (
                        <MixChart
                          groups={backends}
                          label="Attempts by backend"
                          selected={filter.backend}
                          wording={ATTEMPT_WORDING}
                          onPick={(backend) =>
                            setFilter((current) => ({
                              ...current,
                              backend: current.backend === backend ? null : backend,
                            }))
                          }
                        />
                      )}
                    </GaugeSection>
                  </div>
                  <GaugeSection title="Duration by project" readout="each finished run">
                    <DurationsBy rows={scoped} groupBy="project" />
                  </GaugeSection>
                </AccordionPanel>
              </AccordionItem>
            </Accordion>
          </>
        )}
      </OverviewCanvas>
    </div>
  );
};
