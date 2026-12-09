import { describe, expect, it } from "@rstest/core";
import { consumedAssets, producedAssets } from "./runAssets";
import { LOG_VIEW, RUN_TABS, runTabOf } from "./runTabs";

describe("run tabs", () => {
  it("are Overview, Params, Metrics, Monitor, Artifacts, Assets, Attempts, in that order", () => {
    expect([...RUN_TABS]).toEqual([
      "overview",
      "parameters",
      "metrics",
      "monitor",
      "artifacts",
      "assets",
      "executions",
    ]);
  });

  it("show the log under Artifacts", () => {
    expect(runTabOf(LOG_VIEW)).toBe("artifacts");
    for (const tab of RUN_TABS) expect(runTabOf(tab)).toBe(tab);
    // A contributed view (the metrics figure included) stays its own tab.
    expect(runTabOf("molplot")).toBe("molplot");
    expect(runTabOf("some-plugin")).toBe("some-plugin");
  });
});

describe("run assets", () => {
  it("names the inputs the workspace knows and keeps the ones it does not", () => {
    const rows = consumedAssets(
      ["a1", "gone"],
      [
        {
          id: "a1",
          name: "Topology",
          kind: "data",
          status: "ready",
          summary: "",
          updatedAt: "",
          sizeBytes: 10,
          scopeKind: "project",
          file: "top.pdb",
        } as never,
      ],
    );
    expect(rows.map((row) => [row.name, row.file, row.from, row.missing])).toEqual([
      ["Topology", "top.pdb", "project", false],
      ["gone", null, null, true],
    ]);
    expect(consumedAssets(undefined, [])).toEqual([]);
  });

  it("lists what the attempt registered, with the task that did", () => {
    const rows = producedAssets({
      executionId: "e01",
      assets: [
        {
          id: "a2",
          title: "results",
          createdAt: "",
          ref: "molab:asset/a2",
          digest: "d",
          size: 20,
          file: "results.json",
          originKind: "execution",
          task: "analyse",
        },
      ],
    });
    expect(rows).toEqual([
      {
        id: "a2",
        name: "results",
        file: "results.json",
        mediaType: null,
        size: 20,
        from: "analyse",
        missing: false,
      },
    ]);
    expect(producedAssets(null)).toEqual([]);
  });
});
