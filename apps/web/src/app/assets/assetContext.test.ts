import { describe, expect, it } from "@rstest/core";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { AssetSummary } from "@/app/types";
import { assetContext } from "./assetContext";
import { assetKindOf } from "./assetKinds";

const run = (id: string, over: Partial<WorkspaceRunRow> = {}): WorkspaceRunRow => ({
  id,
  name: id,
  workspaceKey: "ws",
  path: `projects/p/experiments/e/runs/${id}`,
  projectId: "p",
  projectName: "Project P",
  experimentId: "e",
  experimentName: "Experiment E",
  definitionHash: "sha256:x",
  experimentRevisionId: "rev",
  inputs: [],
  targetHint: null,
  statusSummary: { total: 1, active: 0, notStarted: false, byStatus: { succeeded: 1 } },
  parameters: {},
  createdAt: "2026-11-01T00:00:00Z",
  executions: [],
  ...over,
});

const asset = (id: string, over: Partial<AssetSummary> = {}): AssetSummary => ({
  id,
  name: `${id}.xyz`,
  kind: "asset",
  status: "active",
  summary: "",
  updatedAt: "2026-11-02T00:00:00Z",
  sizeBytes: 10,
  projectId: "p",
  origin: { kind: "execution", runId: "r1", executionId: "e01", task: "md", uri: null },
  ...over,
});

const imported = (id: string, uri: string): AssetSummary =>
  asset(id, {
    name: `${id}.csv`,
    origin: { kind: "import", runId: null, executionId: null, task: null, uri },
  });

describe("assetKindOf", () => {
  it("reads the name first, then the media type", () => {
    expect(assetKindOf("water.xyz")).toBe("structure");
    expect(assetKindOf("rdf.csv")).toBe("table");
    expect(assetKindOf("model.pt")).toBe("model");
    expect(assetKindOf("tg.png")).toBe("image");
    expect(assetKindOf("run.log")).toBe("text");
    expect(assetKindOf("blob", "image/png")).toBe("image");
    expect(assetKindOf("blob", "application/octet-stream")).toBe("data");
  });
});

describe("assetContext", () => {
  const runs = [
    run("r0"),
    run("r1", { inputs: ["in"] }),
    run("r2", { inputs: ["a"] }),
    run("r3", { inputs: ["a", "in"] }),
  ];
  const assets = [asset("a"), imported("in", "https://zenodo.org/records/1")];

  it("finds the producer, its inputs and the runs that use the asset", () => {
    const context = assetContext(assets[0] as AssetSummary, assets, runs);
    expect(context.producer?.id).toBe("r1");
    expect(context.inputs.map((item) => item.id)).toEqual(["in"]);
    expect(context.usedBy.map((item) => item.id)).toEqual(["r2", "r3"]);
    expect(context.imported).toBe(false);
  });
});
