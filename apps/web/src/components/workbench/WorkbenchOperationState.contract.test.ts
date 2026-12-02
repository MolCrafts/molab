import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@rstest/core";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = resolve(here, "../..");
const readSource = (path: string): string => readFileSync(resolve(srcRoot, path), "utf8");

const ASYNC_SURFACES = [
  "app/renderers/ProjectViewer.tsx",
  "app/renderers/AssetViewer.tsx",
  "plugins/workflow/WorkflowFileViewer.tsx",
  "plugins/workflow/WorkflowSource.tsx",
  "plugins/knowledge/DocTree.tsx",
  // KnowledgeBacklinksCard only mounts when rows exist (no loading/error chrome).
  "app/entities/GlobalCommandPalette.tsx",
] as const;

describe("workbench operation-state contract", () => {
  it("covers every audited fetching or computing surface with one state renderer", () => {
    for (const path of ASYNC_SURFACES) {
      expect(readSource(path), path).toContain("WorkbenchOperationState");
    }
  });
});
