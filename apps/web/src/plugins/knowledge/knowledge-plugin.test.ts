import { beforeEach, describe, expect, it } from "@rstest/core";
import { listEntityTabs } from "@/app/registry";
import { createPluginAPI } from "@/plugins/api/create_api";
import { resetContributionRuntimeForTests } from "@/plugins/contribution-runtime";
import { resetPluginPreferencesForTests, setPluginEnabled } from "@/plugins/preferences";
import knowledgePlugin from "./plugin";

beforeEach(() => {
  resetContributionRuntimeForTests();
  resetPluginPreferencesForTests();
});

describe("knowledge plugin", () => {
  it("registers Knowledge Map only for projects, and removes it on disable or disposal", async () => {
    const { api, disposeAll } = createPluginAPI("knowledge");
    await knowledgePlugin.activate(api);
    expect(listEntityTabs("project")).toMatchObject([
      { value: "relations", label: "Knowledge Map" },
    ]);
    expect(listEntityTabs("experiment")).toEqual([]);
    expect(listEntityTabs("knowledge")).toEqual([]);
    setPluginEnabled("knowledge", false);
    expect(listEntityTabs("project")).toEqual([]);
    setPluginEnabled("knowledge", true);
    expect(listEntityTabs("project")).toHaveLength(1);
    disposeAll();
    expect(listEntityTabs("project")).toEqual([]);
  });
});
