import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@rstest/core";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "../..");
const readWebSource = (path: string): string => readFileSync(resolve(webRoot, path), "utf8");

describe("workbench layout contract", () => {
  it("keeps Dashboard exploratory and Settings in the side bar (L11)", () => {
    const coreNav = readWebSource("plugins/core/navigation.tsx");

    expect(coreNav).toContain("explorer: DashboardExplorer");
    expect(coreNav).toMatch(/id: "dashboard"[\s\S]*?shellMode: "explorer"/);
    expect(coreNav).toMatch(/id: "settings"[\s\S]*?shellMode: "explorer"/);
    expect(coreNav).toContain("explorer: SettingsExplorer");
  });

  it("keeps the workspace Overview a verdict and the shared scope gauges (L01)", () => {
    const workspaceOverview = readWebSource("app/dashboard/WorkspaceOverview.tsx");
    expect(workspaceOverview).toContain('from "@/app/dashboard/scopeGauges"');
    expect(workspaceOverview).toContain("<Verdict");
    expect(workspaceOverview).toContain("<Gauges");
  });

  it("draws a project, an experiment and a run through the same two templates", () => {
    // One Overview: lead, tiles, the level's own gauges, then the children, attention, definition.
    for (const overview of [
      "app/renderers/project/ProjectOverview.tsx",
      "app/renderers/experiment/ExperimentOverview.tsx",
      "app/renderers/run/RunOverview.tsx",
    ]) {
      const source = readWebSource(overview);
      expect(source).toContain("<OverviewTemplate");
      // A level supplies content; the frame is the template's.
      expect(source).not.toMatch(/<OverviewCanvas/);
    }

    // One Explore view: a filter panel that decides what the right side draws.
    for (const explore of [
      "app/renderers/project/ProjectExperiments.tsx",
      "app/renderers/experiment/ExperimentRunsPanel.tsx",
      "app/renderers/run/RunMetricsPanel.tsx",
    ]) {
      expect(readWebSource(explore)).toContain("<ExploreTemplate");
    }

    // Each viewer mounts both.
    const project = readWebSource("app/renderers/ProjectViewer.tsx");
    const experiment = readWebSource("app/renderers/ExperimentViewer.tsx");
    const run = readWebSource("app/renderers/RunViewer.tsx");
    expect(project).toContain("<ProjectOverview");
    expect(project).toContain("<ProjectExperiments");
    expect(project).toContain("<ProjectKnowledge");
    expect(experiment).toContain("<ExperimentOverview");
    expect(experiment).toContain("<ExperimentRuns");
    expect(run).toContain("<RunOverview");
    expect(run).toContain("<RunMetrics");
  });

  it("gives Compare a page frame and a single matrix scrollport", () => {
    const pane = readWebSource("app/compare/ComparePane.tsx");
    const table = readWebSource("app/compare/CompareTable.tsx");
    const dock = readWebSource("app/compare/SelectionPanel.tsx");
    const dialog = readWebSource("app/compare/MetricDetailDialog.tsx");

    // L05: an editor tab with views Table · Chart | MolPlot; runs as columns with a
    // baseline; metric files are read only when the MolPlot view is asked for.
    expect(pane).toContain("EntityPage");
    expect(pane).toContain('title="Compare"');
    expect(pane).toContain("parameterRows(runs, baseline)");
    expect(pane).toContain("CompareBarsChart");
    expect(pane).toContain('view !== "molplot"');
    expect(pane).not.toContain("runs from");
    expect(table).not.toMatch(/import \{[^}]*\bTable\b[^}]*\} from "@\/components\/ui\/table"/);
    expect(table).toContain("visibleRows");
    expect(table).toContain("rowGroups");
    expect(table).toContain("compileRunFilter");
    expect(table).toContain("openMetric");
    expect(table).toContain("nextRunSort");
    expect(table).not.toContain("workspaceLabel} /");
    expect(dock).toContain("hydrateComparisonTree");
    expect(dock).not.toContain("setCategory");
    expect(dock).not.toContain("workspaceLabel} /");
    expect(dialog).toContain('placement="overlay"');
  });
});
