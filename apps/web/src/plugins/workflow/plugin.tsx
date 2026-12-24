import type { MolabPluginModule, PluginAPI } from "@molcrafts/molab-plugin";
import { lazy } from "react";
import { buildRendererRegistryKey } from "@/lib/contribution-types";

const WorkflowFileViewer = lazy(() =>
  import("./WorkflowFileViewer").then((module) => ({ default: module.WorkflowFileViewer })),
);

const workflowPlugin: MolabPluginModule = {
  id: "workflow",
  name: "Workflow",
  version: "1.0.0",
  description: "Workflow graph and source, and workflow.json previews.",
  activate: (api: PluginAPI) => {
    const fileKey = {
      objectType: "workspace-file" as const,
      fileKind: "json" as const,
      contentType: "workflow-graph" as const,
      panelKind: "viewer" as const,
    };
    api.editors.register({
      id: `workflow:file:${buildRendererRegistryKey(fileKey)}`,
      key: fileKey,
      title: "Workflow Preview",
      panelSlot: "center",
      priority: 0,
      Component: WorkflowFileViewer,
    });
  },
};

export default workflowPlugin;
