/**
 * Shared host modules for plugin import-map injection.
 *
 * The specifier list is {@link PluginHostModuleId} in
 * `@molcrafts/molab-plugin`. This map must inject every id on that list, and
 * nothing else — `satisfies` below enforces both directions at compile time.
 */

import * as Fluent from "@fluentui/react-components";
import type { PluginHostModuleId } from "@molcrafts/molab-plugin";
import * as MolabPlugin from "@molcrafts/molab-plugin";
import * as React from "react";
import * as JsxDevRuntime from "react/jsx-dev-runtime";
import * as JsxRuntime from "react/jsx-runtime";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

export const pluginHostModules = {
  "@fluentui/react-components": Fluent,
  react: React,
  "react-dom": ReactDOM,
  "react-dom/client": ReactDOMClient,
  "react/jsx-runtime": JsxRuntime,
  "react/jsx-dev-runtime": JsxDevRuntime,
  "@molcrafts/molab-plugin": MolabPlugin,
} as const satisfies Record<PluginHostModuleId, unknown>;
