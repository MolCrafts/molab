import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup } from "@testing-library/react";
import { renderWorkbench } from "@/__fixtures__/renderWorkbench";
import { AssetContent } from "@/app/assets/AssetContent";
import {
  assetBytesQueryOptions,
  assetTextQueryOptions,
  workspaceFileBytesQueryOptions,
} from "@/app/state/entityQueries";
import type { AssetSummary } from "@/app/types";
import { TextEditor } from "@/plugins/editor/TextEditor";
import { filePreviewPluginRegistry } from "./file-preview-plugins";

rs.mock("@/app/shell/useUnsavedEdits", () => ({ useUnsavedEdits: () => null }));

const asset: AssetSummary = {
  id: "a",
  name: "trajectory",
  file: "payload.dcd",
  projectId: "p",
  kind: "data",
  status: "active",
  summary: "",
  updatedAt: "2026-11-10T00:00:00Z",
  sizeBytes: 5,
};

const BytesPreview = ({ content, bytes }: { content: string; bytes?: Uint8Array }) => (
  <output>{bytes ? Array.from(bytes).join(",") : `text:${content}`}</output>
);
const LengthPreview = ({ content }: { content: string }) => <output>{content.length}</output>;

beforeEach(() => {
  filePreviewPluginRegistry.clear();
  filePreviewPluginRegistry.register({
    id: "binary-preview",
    name: "Binary preview",
    extensions: [".dcd"],
    payload: "bytes",
    Component: BytesPreview,
  });
});

afterEach(() => filePreviewPluginRegistry.clear());

describe("file preview hosts", () => {
  it("passes binary asset content intact to the plugin", () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    client.setQueryData(
      assetBytesQueryOptions("a").queryKey,
      new Uint8Array([0, 255, 128, 195, 40]),
    );
    try {
      const html = renderWorkbench(
        <QueryClientProvider client={client}>
          <AssetContent asset={asset} kind="data" mode="full" />
        </QueryClientProvider>,
      );
      expect(html.getByRole("status").textContent).toBe("0,255,128,195,40");
    } finally {
      client.clear();
    }
  });

  it("opens a binary workspace file directly in its preview", () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const path = "out/a.dcd";
    client.setQueryData(
      workspaceFileBytesQueryOptions(path).queryKey,
      new Uint8Array([0, 255, 128, 195, 40]),
    );
    try {
      const html = renderWorkbench(
        <QueryClientProvider client={client}>
          <TextEditor
            selection={{
              objectType: "workspace-file",
              objectId: path,
              filePath: path,
              fileKind: "unknown",
            }}
            snapshot={{
              projects: [],
              experiments: [],
              runs: [],
              assets: [],
              workflows: [],
              workspaces: [],
            }}
            inspectorTarget={{ kind: "object", objectType: "workspace-file", objectId: path }}
            onInspectorTargetChange={() => {}}
            onRefresh={() => {}}
          />
        </QueryClientProvider>,
      );
      expect(html.getByRole("status").textContent).toBe("0,255,128,195,40");
      expect(html.queryByText("Loading editor")).toBeNull();
      expect(html.queryByRole("button", { name: "Preview to the side" })).toBeNull();
    } finally {
      client.clear();
    }
  });

  it("keeps whole-text plugin input beyond the ordinary text cap", () => {
    filePreviewPluginRegistry.register({
      id: "whole-preview",
      name: "Whole preview",
      extensions: [".custom"],
      whole: true,
      Component: LengthPreview,
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    client.setQueryData(assetTextQueryOptions("a", Number.MAX_SAFE_INTEGER).queryKey, {
      text: "x".repeat(300_001),
      partial: false,
    });
    try {
      const html = renderWorkbench(
        <QueryClientProvider client={client}>
          <AssetContent asset={{ ...asset, file: "payload.custom" }} kind="data" mode="full" />
        </QueryClientProvider>,
      );
      expect(html.getByRole("status").textContent).toBe("300001");
    } finally {
      client.clear();
    }
  });
});

afterEach(cleanup);
