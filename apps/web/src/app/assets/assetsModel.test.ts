import { describe, expect, it } from "@rstest/core";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { AssetSummary } from "@/app/types";
import {
  assetRows,
  citedAssets,
  filterRows,
  groupRows,
  jsonFields,
  summaryOf,
  varyingNumbers,
} from "./assetsModel";

const run = (id: string, over: Partial<WorkspaceRunRow> = {}): WorkspaceRunRow => ({
  id,
  name: id,
  title: id,
  workspaceKey: "ws",
  path: id,
  projectId: "p",
  projectName: "P",
  experimentId: "e",
  experimentName: "size",
  definitionHash: "h",
  experimentRevisionId: "rev",
  inputs: [],
  targetHint: null,
  statusSummary: { total: 1, active: 0, notStarted: false, byStatus: {} },
  parameters: {},
  createdAt: "",
  executions: [],
  ...over,
});

const asset = (
  id: string,
  name: string,
  runId: string | null,
  at = "2026-01-01",
): AssetSummary => ({
  id,
  name,
  kind: "asset",
  status: "active",
  summary: "",
  updatedAt: at,
  sizeBytes: 10,
  projectId: "p",
  mediaType: name === "rdf" ? "text/csv" : "application/json",
  origin: runId
    ? { kind: "execution", runId, executionId: "e01", task: "fit", uri: null }
    : { kind: "import", runId: null, executionId: null, task: null, uri: "file:///x/start.pdb" },
});

const runs = [run("n 1000"), run("n 200"), run("n 500"), run("fit", { inputs: ["b"] })];
const assets = [
  asset("a", "result", "n 1000", "2026-01-03"),
  asset("b", "result", "n 500"),
  asset("c", "result", "n 200"),
  asset("d", "rdf", "n 200"),
  asset("x", "start", null),
];
const cited = citedAssets({
  nodes: [{ relPath: "k/claim.md", name: "claim", title: "D is known" }],
  edges: [
    { source: "k/claim.md", target: "molab:asset/a", kind: "ref" },
    { source: "k/claim.md", target: "molab:asset/a", kind: "ref" },
    { source: "k/claim.md", target: "molab:run/a", kind: "ref" },
  ],
});
const rows = assetRows(assets, runs, cited, [{ id: "p", name: "P" }]);

describe("assets of a project", () => {
  it("know the documents that cite them, once each", () => {
    expect([...cited]).toEqual([["a", [{ path: "k/claim.md", title: "D is known" }]]]);
  });

  it("are grouped by name, used first, then in numeric order", () => {
    const groups = groupRows(rows, "name");
    expect(groups.map((group) => group.key)).toEqual(["rdf", "result", "start"]);
    const result = groups[1];
    expect(result?.rows.map((row) => row.label)).toEqual(["n 1000", "n 500", "n 200"]);
    expect([result?.size, result?.created]).toEqual([30, "2026-01-03"]);
  });

  it("keep an import apart when grouped by experiment", () => {
    expect(groupRows(rows, "experiment").map(({ key, rows }) => [key, rows.length])).toEqual([
      ["Imported", 1],
      ["size", 4],
    ]);
  });

  it("are filtered by text and by kind together", () => {
    expect(filterRows(rows, "N 200", new Set()).map((row) => row.asset.id)).toEqual(["c", "d"]);
    expect(filterRows(rows, "n 200", new Set(["table"])).map((row) => row.asset.id)).toEqual(["d"]);
  });

  it("are summed up by the value they share", () => {
    expect(summaryOf(["fit", "fit", ""], "tasks")).toBe("fit");
    expect(summaryOf(["fit", "melt"], "tasks")).toBe("2 tasks");
  });
});

describe("jsonFields", () => {
  it("reads the fields of an object only", () => {
    expect(jsonFields('{"d": 0.5, "kind": "msd", "seeds": [1, 2]}')).toEqual([
      ["d", "0.5"],
      ["kind", "msd"],
      ["seeds", "[1,2]"],
    ]);
    expect(jsonFields("[1]")).toBeNull();
    expect(jsonFields("{")).toBeNull();
  });
});

describe("varyingNumbers", () => {
  it("keeps the numbers every file has and that differ", () => {
    const files = [
      '{"steps": 10, "name": "a", "d": 0.1, "p": 1, "t": 3}',
      '{"steps": 10, "name": "b", "d": 0.2, "p": 2}',
    ];
    expect(varyingNumbers(files, 3)).toEqual(["d", "p"]);
    expect(varyingNumbers(files, 1)).toEqual(["d"]);
  });
});
