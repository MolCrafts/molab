/**
 * Build the Molab Workflow Preview extension.
 *
 *   - extension host:  src/extension.ts  -> dist/extension.js   (node / cjs)
 *   - webview bundle:  webview/main.tsx  -> dist/webview.js      (browser / iife)
 *                      (+ dist/webview.css for the document and FlowGram canvas)
 *
 * The webview reuses the molab UI components directly: the `@/` alias points at
 * `../web/src`, so `import { WorkflowPreview } from "@/components/workflow"`
 * resolves to the very files `molab serve` ships. All third-party packages
 * (React, FlowGram, Fluent UI) resolve from the hoisted repo-root
 * `node_modules`.
 */

import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const uiSrc = resolve(here, "../web/src");
const dist = resolve(here, "dist");
const watch = process.argv.includes("--watch");

if (!existsSync(uiSrc)) {
  console.error(`[build] cannot find molab UI src at ${uiSrc}`);
  process.exit(1);
}
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const nodePaths = [
  resolve(here, "../../node_modules"),
  resolve(here, "../web/node_modules"),
];

/** Shared esbuild settings. */
const common = {
  bundle: true,
  sourcemap: true,
  logLevel: "info",
  nodePaths,
};

const extensionConfig = {
  ...common,
  entryPoints: [resolve(here, "src/extension.ts")],
  outfile: resolve(dist, "extension.js"),
  platform: "node",
  format: "cjs",
  target: "node18",
  external: ["vscode"],
};

const webviewConfig = {
  ...common,
  entryPoints: [resolve(here, "webview/main.tsx")],
  outfile: resolve(dist, "webview.js"),
  platform: "browser",
  format: "iife",
  target: "es2020",
  jsx: "automatic",
  alias: { "@": uiSrc },
  loader: { ".css": "css", ".png": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
};

if (watch) {
  const ctxExt = await esbuild.context(extensionConfig);
  const ctxWeb = await esbuild.context(webviewConfig);
  await Promise.all([ctxExt.watch(), ctxWeb.watch()]);
  console.log("[build] watching…");
} else {
  await Promise.all([esbuild.build(extensionConfig), esbuild.build(webviewConfig)]);
  console.log("[build] done");
}
