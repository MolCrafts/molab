/**
 * Workflow UI plugin contract — contribution ids, pluginId stamping, and
 * user-disable filtering. Does not import the real Flowgram-backed viewers
 * (CSS/DOM); stubs stand in for Components.
 */

import { beforeEach, describe, expect, it } from "@rstest/core";
import { registerRendererContribution, tryResolveRenderer } from "@/app/registry";
import {
  resetContributionRuntimeForTests,
  runWithPluginContext,
} from "@/plugins/contribution-runtime";
import {
  isPluginEnabled,
  resetPluginPreferencesForTests,
  setPluginEnabled,
} from "@/plugins/preferences";

// Re-declare the register body with stubs so rstest never loads flowgram CSS.
const registerWorkflowContributions = (): void => {
  const Stub = (() => null) as never;
  registerRendererContribution({
    id: "workflow:file:workspace-file::json::workflow-graph::viewer",
    key: {
      objectType: "workspace-file",
      fileKind: "json",
      contentType: "workflow-graph",
      panelKind: "viewer",
    },
    title: "Workflow Preview",
    panelSlot: "center",
    priority: 0,
    Component: Stub,
  });
};

beforeEach(() => {
  resetContributionRuntimeForTests();
  resetPluginPreferencesForTests();
});

describe("workflow plugin", () => {
  it("stamps pluginId, and drops out of resolve when the plugin is user-disabled", () => {
    runWithPluginContext("workflow", () => {
      registerWorkflowContributions();
    });
    expect(
      tryResolveRenderer({
        objectType: "workspace-file",
        fileKind: "json",
        contentType: "workflow-graph",
        panelKind: "viewer",
      })?.pluginId,
    ).toBe("workflow");
    registerRendererContribution({
      id: "test:fallback-run",
      pluginId: "core",
      key: {
        objectType: "run",
        fileKind: "json",
        contentType: "metadata",
        panelKind: "viewer",
      },
      title: "Core Run",
      panelSlot: "center",
      priority: 0,
      Component: (() => null) as never,
    });
    runWithPluginContext("molq", () => {
      registerRendererContribution({
        id: "molq:run-viewer",
        key: {
          objectType: "run",
          fileKind: "json",
          contentType: "metadata",
          panelKind: "viewer",
        },
        title: "Molq Run",
        panelSlot: "center",
        priority: 100,
        Component: (() => null) as never,
      });
    });

    expect(
      tryResolveRenderer({
        objectType: "run",
        fileKind: "json",
        contentType: "metadata",
        panelKind: "viewer",
      })?.title,
    ).toBe("Molq Run");

    setPluginEnabled("molq", false);
    expect(isPluginEnabled("molq")).toBe(false);
    expect(
      tryResolveRenderer({
        objectType: "run",
        fileKind: "json",
        contentType: "metadata",
        panelKind: "viewer",
      })?.title,
    ).toBe("Core Run");

    setPluginEnabled("workflow", false);
    expect(
      tryResolveRenderer({
        objectType: "workspace-file",
        fileKind: "json",
        contentType: "workflow-graph",
        panelKind: "viewer",
      }),
    ).toBeNull();
  });
});
