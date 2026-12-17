import type { MolabPluginModule, PluginAPI } from "@molcrafts/molab-plugin";
import { registerDefaultRenderers } from "@/app/renderers/registerRenderers";
import { WorkflowPreview } from "@/components/previews/WorkflowPreview";
import { lazyWithPrefetch } from "@/lib/lazy-with-prefetch";
import { getHostActions } from "@/plugins/host_actions";
import { registerCoreNavigation } from "./navigation";

const MarkdownPreview = lazyWithPrefetch(() =>
  import("@/components/previews/MarkdownPreview").then((module) => ({
    default: module.MarkdownPreview,
  })),
);

const corePlugin: MolabPluginModule = {
  id: "core",
  name: "Core",
  version: "1.0.0",
  description: "Built-in project, experiment, and run surfaces.",
  userToggleable: false,
  activate: (api: PluginAPI) => {
    registerCoreNavigation(api);
    registerDefaultRenderers(api);

    api.filePreviews.register({
      id: "core:markdown-preview",
      name: "Markdown Preview",
      extensions: [".md", ".markdown"],
      priority: 20,
      Component: MarkdownPreview,
    });

    api.filePreviews.register({
      id: "core:workflow-preview",
      name: "Workflow Preview",
      extensions: [],
      priority: 30,
      canHandle: ({ name, path }) => {
        const candidate = `${name} ${path}`.toLowerCase();
        return candidate.includes("workflow.");
      },
      Component: WorkflowPreview,
    });

    api.commands.register("reload-window", () => getHostActions().reloadWindow(), {
      title: "Reload window",
      category: "View",
    });
    api.commands.register("reload-active", () => getHostActions().reloadActiveView(), {
      title: "Reload active view",
      category: "View",
    });
    api.commands.register("reconnect-remote", () => getHostActions().reconnectRemote(), {
      title: "Reconnect remote",
      category: "View",
      isVisible: () => getHostActions().isRemote(),
    });

    // Shell layout (L00). Web-safe keys only: ⌘B ⌘J ⌘W ⌘T stay with the browser.
    const shell = (
      id: string,
      title: string,
      keybinding: string,
      run: () => void,
      isVisible?: () => boolean,
    ): void => {
      api.commands.register(id, run, { title, category: "View", keybinding, isVisible });
    };
    shell("toggle-side-bar", "Toggle side bar", "alt+b", () => getHostActions().toggleSideBar());
    shell(
      "toggle-panel",
      "Toggle panel",
      "alt+j",
      () => getHostActions().togglePanel(),
      () => getHostActions().hasPanel(),
    );
    shell("close-editor", "Close editor", "alt+w", () => getHostActions().closeEditor());
    shell("previous-editor", "Previous editor", "alt+bracketleft", () =>
      getHostActions().cycleEditor(-1),
    );
    shell("next-editor", "Next editor", "alt+bracketright", () => getHostActions().cycleEditor(1));
    shell("focus-next-region", "Focus next region", "f6", () => getHostActions().focusRegion(1));
    shell("focus-previous-region", "Focus previous region", "shift+f6", () =>
      getHostActions().focusRegion(-1),
    );
  },
};

export default corePlugin;
