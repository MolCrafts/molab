/**
 * The internal `editor` UI plugin wires its text editor as the renderer for
 * the `panelKind:"editor"` slot at `objectType:"workspace-file"`,
 * `contentType:"text"`, for six fileKinds, each at a low priority so an
 * alternative editor can override it.
 */

import { beforeEach, describe, expect, it } from "@rstest/core";
import type React from "react";
import { registerRendererContribution } from "@/app/registry";
import type { FileKind, RendererKey, RendererProps } from "@/app/types";
import { createPluginAPI } from "@/plugins/api/create_api";
import {
  resetContributionRuntimeForTests,
  resolveRendererContribution,
} from "@/plugins/contribution-runtime";
import editorPlugin from "@/plugins/editor";

const ALT_EDITOR: React.ComponentType<RendererProps> = () => null;

const EDITOR_FILE_KINDS: FileKind[] = ["yaml", "json", "python", "markdown", "text", "unknown"];

const editorKey = (fileKind: FileKind): RendererKey => ({
  objectType: "workspace-file",
  fileKind,
  contentType: "text",
  panelKind: "editor",
});

beforeEach(() => {
  resetContributionRuntimeForTests();
  void editorPlugin.activate(createPluginAPI("editor").api);
});

describe("editor plugin", () => {
  it.each(EDITOR_FILE_KINDS)("resolves an editor renderer for fileKind=%s", (fileKind) => {
    expect(resolveRendererContribution(editorKey(fileKind))?.panelSlot).toBe("center");
  });

  it("lets a higher-priority alternative editor override the default", () => {
    const pythonKey = editorKey("python");
    expect(resolveRendererContribution(pythonKey)?.Component).not.toBe(ALT_EDITOR);
    registerRendererContribution({
      id: "alt-editor:python",
      priority: 100,
      key: pythonKey,
      title: "Alternative Python Editor",
      panelSlot: "center",
      Component: ALT_EDITOR,
    });
    expect(resolveRendererContribution(pythonKey)?.id).toBe("alt-editor:python");
  });
});
