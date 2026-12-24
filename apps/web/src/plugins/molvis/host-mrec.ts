/**
 * Host I/O adapter: workspace.fs as a molvis mrec directory source.
 *
 * No record-root walking here — molvis resolves the store. The run directory
 * this is rooted at comes from the run the server described; a workspace path
 * is made of names (an experiment's slug, a run's parameters) and rebuilding
 * one from ids points at a directory that was never there.
 */

import type { MrecDirectorySource } from "@molcrafts/molvis-stage/io";
import { getWorkspaceFs, type WorkspaceFs } from "@/lib/workspace-fs";
import { join } from "@/lib/workspace-path";

export const workspaceMrecSource = (
  runDirRel: string,
  fs: WorkspaceFs = getWorkspaceFs(),
): MrecDirectorySource => ({
  list: async (path) => {
    const full = path ? join(runDirRel, path) : runDirRel;
    const entries = await fs.listdir(full, { maxDepth: 1 });
    return entries.map((entry) => ({
      name: entry.name,
      kind: entry.kind === "file" ? "file" : "directory",
    }));
  },
  read: async (path) => {
    const blob = await fs.readBlob(join(runDirRel, path));
    return new Uint8Array(await blob.arrayBuffer());
  },
});

/** Restrict a source to one store directory; paths handed to molvis are store-relative. */
export const scopedMrecSource = (
  source: MrecDirectorySource,
  storeRoot: string,
): MrecDirectorySource => ({
  list: (path) => source.list(path ? join(storeRoot, path) : storeRoot),
  read: (path) => source.read(join(storeRoot, path)),
});
