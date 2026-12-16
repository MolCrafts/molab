import { beforeEach, describe, expect, it } from "@rstest/core";
import { listFileTypeContributions, listRunViewContributions } from "@/lib/contribution-runtime";
import { createPluginAPI } from "@/plugins/api/create_api";
import { resetContributionRuntimeForTests } from "@/plugins/contribution-runtime";
import { listCommands, listStatusBarItems } from "@/plugins/contributions/workbench";
import molplotPlugin from "@/plugins/molplot/plugin";
import molrsPlugin from "@/plugins/molrs/plugin";

beforeEach(() => {
  resetContributionRuntimeForTests();
});

function SampleFileType(): null {
  return null;
}

describe("createPluginAPI", () => {
  it("namespaces commands and status-bar items, keeps file-type ids, and disposes them all", () => {
    const { api, disposeAll } = createPluginAPI("sample");
    api.commands.register("reload", () => {}, { title: "Reload" });
    api.commands.register("second", () => {});
    api.statusBar.register({ id: "jobs", text: "0 jobs", command: "reload" });
    api.fileTypes.register({
      id: "sample:run-tab",
      objectType: "run",
      value: "sample",
      label: "Sample",
      matcher: { patterns: ["*.sample"] },
      Component: SampleFileType,
    });

    expect(listCommands().map((command) => command.id)).toEqual([
      "plugin.sample.reload",
      "plugin.sample.second",
    ]);
    expect(listStatusBarItems()[0]?.id).toBe("plugin.sample.jobs");
    expect(listStatusBarItems()[0]?.command).toBe("plugin.sample.reload");
    expect(listFileTypeContributions("run").map((item) => item.id)).toEqual(["sample:run-tab"]);
    disposeAll();
    expect(listCommands()).toEqual([]);
  });

  it("molplot claims no format by itself; a contributed reader is what makes a file plottable", () => {
    // molplot displays; it owns no format. With no reader contributed, the
    // view exists and matches nothing — which is the whole point of the seam.
    // molrs owns the formats and contributes the readers; composing the two
    // plugins is what lights up the view.
    const metrics = { name: "metrics.mlp.jsonl", relPath: "out/metrics.mlp.jsonl", type: "file" };
    void molplotPlugin.activate(createPluginAPI("molplot").api);
    const molplot = listRunViewContributions().find((item) => item.id === "molplot");
    expect(molplot).toBeDefined();
    expect(listFileTypeContributions("run").some((item) => item.pluginId === "molplot")).toBe(
      false,
    );
    expect(molplot?.files?.matches?.(metrics)).toBe(false);

    void molrsPlugin.activate(createPluginAPI("molrs").api);
    expect(molplot?.files?.matches?.(metrics)).toBe(true);
  });
});
