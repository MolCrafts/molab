/**
 * Pure plugin-loader logic for third-party UI bundles.
 *
 * Flow:
 *   1. Fetch ``GET /api/plugins`` — returns a list of `PluginManifest`
 *      descriptors, each carrying the bundle id and two URLs.
 *   2. For each descriptor, fetch its `manifestUrl` and validate the
 *      body against the {@link UiBundleManifest} schema.
 *   3. Skip the bundle (with a warning) when the manifest's
 *      `api_version` does not match the build-time
 *      `UI_PLUGIN_API_VERSION` constant.
 *   4. Resolve the entry URL — `manifest.entry` (default `index.js`)
 *      against the descriptor's `entryUrl` directory — and dynamic-
 *      import it through `state.dynamicImport`.
 *   5. Validate the module's default export and call its `activate(api)` method.
 *
 * Failures at every step are isolated with `console.warn` so a single
 * broken third-party bundle cannot block other plugins.
 *
 * Kept separate from `runtime.ts` so unit tests can drive the flow
 * without pulling in `corePlugin`'s DOM-bound transitive imports.
 */

import { PluginsService } from "@/api/generated/services/PluginsService";
import { mountPath } from "@/lib/mount";
import { createPluginAPI } from "@/plugins/api/create_api";
import { registerPluginCatalogEntry } from "@/plugins/catalog";
import { runWithPluginContext } from "@/plugins/contribution-runtime";
import type {
  InternalPluginDescriptor,
  MolabPluginModule,
  PluginManifest,
  UiBundleManifest,
} from "@/plugins/types";

/**
 * UI-plugin contract version frozen into this build. Each third-party
 * `manifest.json` declares its own `api_version`; the loader skips
 * bundles whose value does not match this constant.
 */
export const UI_PLUGIN_API_VERSION = "1";

type DynamicImport = (specifier: string) => Promise<unknown>;

type ManifestFetcher = (url: string) => Promise<UiBundleManifest>;

const defaultDynamicImport: DynamicImport = async (specifier) => {
  const { importRemotePlugin } = await import("./host_loader");
  return importRemotePlugin(specifier);
};

const defaultFetchManifest: ManifestFetcher = async (url) => {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`fetch ${url} -> HTTP ${response.status}`);
  }
  return (await response.json()) as UiBundleManifest;
};

export interface LoaderState {
  installed: Set<string>;
  internalPromises: Map<string, Promise<void>>;
  remotePromises: Map<string, Promise<void>>;
  dynamicImport: DynamicImport;
  fetchManifest: ManifestFetcher;
}

export const createLoaderState = (): LoaderState => ({
  installed: new Set<string>(),
  internalPromises: new Map<string, Promise<void>>(),
  remotePromises: new Map<string, Promise<void>>(),
  dynamicImport: defaultDynamicImport,
  fetchManifest: defaultFetchManifest,
});

export const registerInternalPluginDescriptors = (
  descriptors: readonly InternalPluginDescriptor[],
): void => {
  for (const descriptor of descriptors) {
    registerPluginCatalogEntry({
      id: descriptor.id,
      name: descriptor.name,
      description: descriptor.description,
      userToggleable: descriptor.userToggleable,
    });
  }
};

/** Load one bundled plugin exactly once while isolating a broken chunk. */
export const loadInternalPlugin = (
  state: LoaderState,
  descriptor: InternalPluginDescriptor,
): Promise<void> => {
  if (state.installed.has(descriptor.id)) {
    return Promise.resolve();
  }
  const cached = state.internalPromises.get(descriptor.id);
  if (cached) {
    return cached;
  }

  const promise = descriptor
    .load()
    .then((module) => {
      const plugin = pluginFromModule(module);
      if (!plugin || plugin.id !== descriptor.id) {
        console.warn(
          `[plugins] internal plugin "${descriptor.id}" did not export the matching MolabPluginModule`,
        );
        return;
      }
      return registerPluginInstance(state, plugin);
    })
    .catch((error) => {
      console.warn(`[plugins] failed to load internal plugin "${descriptor.id}":`, error);
      state.internalPromises.delete(descriptor.id);
    });

  state.internalPromises.set(descriptor.id, promise);
  return promise;
};

const registerPluginInstance = async (
  state: LoaderState,
  plugin: MolabPluginModule,
): Promise<void> => {
  if (state.installed.has(plugin.id)) {
    return;
  }
  state.installed.add(plugin.id);

  registerPluginCatalogEntry({
    id: plugin.id,
    name: plugin.name ?? plugin.id,
    description: plugin.description,
    userToggleable: plugin.userToggleable ?? true,
  });

  const { api, disposeAll } = createPluginAPI(plugin.id);
  try {
    await runWithPluginContext(plugin.id, () => plugin.activate(api));
  } catch (error) {
    state.installed.delete(plugin.id);
    disposeAll();
    throw error;
  }
};

const looksLikeUiBundleManifest = (mod: unknown): mod is UiBundleManifest => {
  if (!mod || typeof mod !== "object") {
    return false;
  }
  const m = mod as Record<string, unknown>;
  return (
    typeof m.id === "string" &&
    typeof m.name === "string" &&
    typeof m.version === "string" &&
    typeof m.api_version === "string"
  );
};

const hasPluginShape = (value: unknown): value is MolabPluginModule => {
  if (!value || typeof value !== "object") {
    return false;
  }
  return (
    "id" in value &&
    typeof value.id === "string" &&
    "activate" in value &&
    typeof value.activate === "function"
  );
};

const pluginFromModule = (mod: unknown): MolabPluginModule | null => {
  if (!mod || typeof mod !== "object" || !("default" in mod)) return null;
  const entry = mod.default;
  const plugin: unknown = typeof entry === "function" ? Reflect.construct(entry, []) : entry;
  return hasPluginShape(plugin) ? plugin : null;
};

const resolveEntryUrl = (descriptor: PluginManifest, manifest: UiBundleManifest): string => {
  const entry = manifest.entry;
  if (!entry || entry === "index.js") {
    return descriptor.entryUrl;
  }
  // Resolve `entry` relative to the bundle's directory — that is, the
  // directory containing `descriptor.entryUrl`. We don't use the URL
  // constructor because relative resolution against a relative URL
  // requires a base; a string slice is unambiguous and bundler-safe.
  const lastSlash = descriptor.entryUrl.lastIndexOf("/");
  const dir = lastSlash >= 0 ? descriptor.entryUrl.slice(0, lastSlash + 1) : "";
  return `${dir}${entry}`;
};

export const loadRemotePlugin = (state: LoaderState, descriptor: PluginManifest): Promise<void> => {
  const cached = state.remotePromises.get(descriptor.id);
  if (cached) {
    return cached;
  }
  const promise = (async () => {
    let manifest: UiBundleManifest;
    try {
      const body = await state.fetchManifest(mountPath + descriptor.manifestUrl);
      if (!looksLikeUiBundleManifest(body)) {
        console.warn(
          `[plugins] manifest at ${descriptor.manifestUrl} did not match UiBundleManifest schema; skipping ${descriptor.id}`,
        );
        return;
      }
      manifest = body;
    } catch (error) {
      console.warn(`[plugins] failed to fetch manifest for "${descriptor.id}":`, error);
      state.remotePromises.delete(descriptor.id);
      return;
    }

    if (manifest.api_version !== UI_PLUGIN_API_VERSION) {
      console.warn(
        `[plugins] "${descriptor.id}" targets api_version=${manifest.api_version} but UI build expects ${UI_PLUGIN_API_VERSION}; skipping`,
      );
      return;
    }

    const entryUrl = resolveEntryUrl(descriptor, manifest);
    try {
      const mod = await state.dynamicImport(
        entryUrl.startsWith("/") ? mountPath + entryUrl : entryUrl,
      );
      const plugin = pluginFromModule(mod);
      if (!plugin) {
        console.warn(
          `[plugins] remote plugin "${descriptor.id}" loaded from ${entryUrl} did not export a MolabPluginModule`,
        );
        return;
      }
      await registerPluginInstance(state, plugin);
    } catch (error) {
      console.warn(
        `[plugins] failed to load remote plugin "${descriptor.id}" from ${entryUrl}:`,
        error,
      );
      state.remotePromises.delete(descriptor.id);
    }
  })();
  state.remotePromises.set(descriptor.id, promise);
  return promise;
};

/**
 * Fetch `/api/plugins` and dispatch each descriptor through
 * {@link loadRemotePlugin}. Failures are isolated.
 */
export const discoverAndLoad = async (state: LoaderState): Promise<void> => {
  let listing: Awaited<ReturnType<typeof PluginsService.listPlugins>>;
  try {
    listing = await PluginsService.listPlugins();
  } catch (error) {
    console.warn("[plugins] /api/plugins fetch failed:", error);
    return;
  }
  await Promise.all(listing.plugins.map((descriptor) => loadRemotePlugin(state, descriptor)));
};
