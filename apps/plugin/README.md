# `@molcrafts/molab-plugin`

Authoring SDK for Molab workbench plugins. Copy of the MolVis plugin
**pattern** (domain `PluginAPI`, namespaced ids, host-injected externals) —
not a shared UI package.

```ts
import { MolabPlugin, type PluginAPI } from "@molcrafts/molab-plugin";

export default class Greeter extends MolabPlugin {
  readonly id = "greeter";
  readonly name = "Greeter";
  readonly version = "0.1.0";
  activate(api: PluginAPI) {
    api.commands.register("hello", () => api.log.info("hello"), {
      title: "Say hello",
    });
  }
}
```

Use `pluginExternals` from `@molcrafts/molab-plugin/externals` in the plugin
build. The workbench supplies React, React DOM, the JSX runtimes,
`@fluentui/react-components` and the SDK to native ESM plugins. Contributed
views inherit the workbench provider’s color mode and text size.

Plugins that use icons declare `@fluentui/react-icons` as a dependency and
bundle the icons they import by name. The SDK supplies Molab’s run context
and data hooks.
