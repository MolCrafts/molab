/** Expose the workbench's bundled modules to native ESM plugins. */
import { pluginHostModules } from "./host_shared";

const hostKey = "__MOLAB_PLUGIN_HOST_MODULES__";
Object.assign(globalThis, { [hostKey]: pluginHostModules });

const imports = Object.fromEntries(
  Object.entries(pluginHostModules).map(([specifier, namespace]) => {
    const names = Object.keys(namespace).filter(
      (name) => name !== "default" && name !== "__esModule" && /^[A-Za-z_$][\w$]*$/.test(name),
    );
    const source = [
      `const mod = globalThis[${JSON.stringify(hostKey)}][${JSON.stringify(specifier)}];`,
      "export default mod.default ?? mod;",
      ...names.map((name) => `export const ${name} = mod[${JSON.stringify(name)}];`),
    ].join("\n");
    return [specifier, URL.createObjectURL(new Blob([source], { type: "text/javascript" }))];
  }),
);
const map = document.createElement("script");
map.type = "importmap";
map.textContent = JSON.stringify({ imports });
document.head.append(map);

export const importRemotePlugin = (entry: string): Promise<unknown> =>
  import(/* webpackIgnore: true */ new URL(entry, document.baseURI).href);
