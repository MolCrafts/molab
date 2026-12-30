import { beforeEach, describe, expect, it } from "@rstest/core";
import { applicableRunViews } from "@/app/renderers/run/useRunViews";
import { listRunViewContributions } from "@/lib/contribution-runtime";
import { filePreviewPluginRegistry } from "@/lib/file-preview-plugins";
import { createPluginAPI } from "@/plugins/api/create_api";
import { resetContributionRuntimeForTests } from "@/plugins/contribution-runtime";
import molvisPlugin from "@/plugins/molvis";
import type { FileMatchContext } from "@/plugins/types";

const ctx = (relPath: string, overrides: Partial<FileMatchContext> = {}): FileMatchContext => ({
  name: relPath.split("/").pop() ?? relPath,
  relPath,
  size: 1024,
  type: "file",
  ...overrides,
});

beforeEach(() => {
  // Clears both the FileTypeContribution and FilePreviewPlugin runtimes.
  resetContributionRuntimeForTests();
  void molvisPlugin.activate(createPluginAPI("molvis").api);
});

describe("molvis dataset FilePreviewPlugin", () => {
  it("resolves a sidecar-flagged file to the dataset-preview plugin", () => {
    const plugin = filePreviewPluginRegistry.getPluginForFile("qm9.tar.bz2", "data/qm9.tar.bz2", {
      hasPreviewSidecar: true,
    });
    expect(plugin?.id).toBe("molvis:dataset-preview");
  });

  it("does not resolve when the file is not flagged and matches no extension", () => {
    const plugin = filePreviewPluginRegistry.getPluginForFile("qm9.tar.bz2", "data/qm9.tar.bz2", {
      hasPreviewSidecar: false,
    });
    expect(plugin).toBeNull();
  });
});

describe("MolVis run view discovery", () => {
  const molvisView = (file: FileMatchContext) =>
    applicableRunViews(listRunViewContributions(), [file]).find(
      (view) => view.contribution.id === "molvis",
    );

  it("keeps sidecar datasets off the run view but discovers extension-matched trajectories", () => {
    expect(molvisView(ctx("data/qm9.tar.bz2", { hasPreviewSidecar: true }))).toBeUndefined();
    const molvis = molvisView(ctx("run/traj.lammpstrj"));
    expect(molvis?.files.map((f) => f.relPath)).toContain("run/traj.lammpstrj");
  });
});
