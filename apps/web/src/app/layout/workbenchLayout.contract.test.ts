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
