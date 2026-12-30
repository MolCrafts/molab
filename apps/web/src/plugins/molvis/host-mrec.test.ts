import { describe, expect, it } from "@rstest/core";

import type { WorkspaceDirent, WorkspaceFs } from "@/lib/workspace-fs";

import { scopedMrecSource, workspaceMrecSource } from "./host-mrec";

const dirent = (
  path: string,
  kind: "file" | "directory",
  children: WorkspaceDirent[] = [],
): WorkspaceDirent => ({
  name: path.split("/").pop() ?? path,
  path,
  kind,
  sizeBytes: kind === "file" ? 1 : null,
  mtime: null,
  children,
  childrenLoaded: true,
});

describe("workspaceMrecSource", () => {
  it("lists and reads paths relative to the run directory", async () => {
    const files: Record<string, Uint8Array> = {
      "projects/p/experiments/e/runs/run-1/artifacts/pkg/zarr.json": new Uint8Array([1, 2]),
    };
    const fs: WorkspaceFs = {
      root: null,
      listdir: async (path) => {
        if (path.endsWith("artifacts/pkg")) {
          return [dirent(`${path}/zarr.json`, "file"), dirent(`${path}/frame`, "directory")];
        }
        return [];
      },
      readText: async () => {
        throw new Error("unused");
      },
      readBlob: async (path) => {
        const copy = new ArrayBuffer(files[path]?.byteLength ?? 0);
        if (files[path]) new Uint8Array(copy).set(files[path]);
        return new Blob([copy]);
      },
    };
    const source = workspaceMrecSource("projects/p/experiments/e/runs/run-1", fs);
    const listing = await source.list("artifacts/pkg");
    expect(listing.map((e) => e.name).sort()).toEqual(["frame", "zarr.json"]);
    const bytes = await source.read("artifacts/pkg/zarr.json");
    expect(Array.from(bytes)).toEqual([1, 2]);
  });
});

describe("what the store is rooted at", () => {
  /**
   * A discovered ``relPath`` is relative to the *attempt*, not the run.
   *
   * Rooting the source at the run directory drops the ``executions/<id>/``
   * segment, so every read resolves to a directory that does not exist and
   * molvis fails on open. The server reports the attempt's directory as
   * ``RunFilesResponse.runDir``; that is what must be passed here.
   */
  it("reads under the attempt, not the run", async () => {
    const asked: string[] = [];
    const fs: WorkspaceFs = {
      root: null,
      listdir: async (path) => {
        asked.push(path);
        return [];
      },
      readText: async () => {
        throw new Error("unused");
      },
      readBlob: async (path) => {
        asked.push(path);
        return new Blob([new ArrayBuffer(0)]);
      },
    };
    const attempt = "projects/p/experiments/e/runs/dp=5_seed=42/executions/e02";
    const source = scopedMrecSource(workspaceMrecSource(attempt, fs), "out/grow/final.mrec");

    await source.list("");
    await source.read("zarr.json");

    expect(asked).toEqual([
      `${attempt}/out/grow/final.mrec`,
      `${attempt}/out/grow/final.mrec/zarr.json`,
    ]);
    for (const path of asked) {
      expect(path).toContain("/executions/e02/");
    }
  });
});
