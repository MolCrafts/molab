import { ServerRegular } from "@fluentui/react-icons";
import type { MolabPluginModule, PluginAPI } from "@molcrafts/molab-plugin";
import { lazy } from "react";
import { SCHEDULER_FILES } from "./job";

const MolqRunView = lazy(() =>
  import("./MolqRunView").then((module) => ({ default: module.MolqRunView })),
);

const molqPlugin: MolabPluginModule = {
  id: "molq",
  name: "Molq",
  version: "1.0.0",
  description: "The scheduler job behind an attempt: its state, request, times and output.",
  activate: (api: PluginAPI) => {
    api.runViews.register({
      id: "molq",
      label: "Molq",
      icon: ServerRegular,
      order: 30,
      files: SCHEDULER_FILES,
      Component: MolqRunView,
    });
  },
};

export default molqPlugin;
