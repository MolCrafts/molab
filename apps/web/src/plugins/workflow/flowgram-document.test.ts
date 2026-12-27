import { describe, expect, it } from "@rstest/core";
import {
  buildFlowgramDocument,
  flowgramDocToTaskGraphJson,
  loopPortsOf,
  parseTaskGraphIr,
  readingDocument,
  taskGraphToWireDocument,
} from "./flowgram-document";
import type { TaskGraphJson } from "./task-graph-ir";

const linear: TaskGraphJson = {
  task_configs: [
    { id: "fetch", type: "fetcher", position: { x: 0, y: 0 } },
    { id: "process", type: "processor", position: { x: 0, y: 140 } },
    { id: "report", type: "reporter", position: { x: 0, y: 280 } },
  ],
  links: [
    { from: "fetch", to: "process", kind: "data" },
    { from: "process", to: "report", kind: "data" },
  ],
};

const diamond: TaskGraphJson = {
  task_configs: [
    { id: "ingest", type: "ingester" },
    { id: "branchA", type: "filterer" },
    { id: "branchB", type: "filterer" },
    { id: "merge", type: "merger" },
  ],
  links: [
    { from: "ingest", to: "branchA", kind: "data" },
    { from: "ingest", to: "branchB", kind: "data" },
    { from: "branchA", to: "merge", kind: "data" },
    { from: "branchB", to: "merge", kind: "data" },
  ],
};

describe("buildFlowgramDocument", () => {
  it("emits one node per task_config (position + identity) and one edge per link", () => {
    const doc = buildFlowgramDocument(linear);
    expect(doc.nodes).toHaveLength(3);
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    expect(byId.get("process")?.meta.position).toEqual({ x: 0, y: 140 });
    expect(byId.get("report")?.data).toMatchObject({ taskId: "report", taskType: "reporter" });
    expect(doc.edges.map((e) => [e.sourceNodeID, e.targetNodeID])).toEqual([
      ["fetch", "process"],
      ["process", "report"],
    ]);
  });

  it("drops links pointing to unknown task ids (self-loop on a known node is valid)", () => {
    const ir: TaskGraphJson = {
      task_configs: [{ id: "a", type: "t" }],
      links: [
        { from: "a", to: "ghost" },
        { from: "phantom", to: "a" },
        { from: "a", to: "a" }, // self-loop on a known node IS valid
      ],
    };
    const doc = buildFlowgramDocument(ir);
    expect(doc.edges).toHaveLength(1);
    expect(doc.edges[0]).toMatchObject({ sourceNodeID: "a", targetNodeID: "a" });
  });

  it("renders parallel branches with distinct fallback positions", () => {
    const doc = buildFlowgramDocument(diamond);
    const byId = new Map(doc.nodes.map((n) => [n.id, n.meta.position]));
    const a = byId.get("branchA");
    const b = byId.get("branchB");
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    // The two parallel branches must not collapse onto the same point.
    expect(a).not.toEqual(b);
  });

  it("survives a cyclic IR — every node still has a numeric position", () => {
    const ir: TaskGraphJson = {
      task_configs: [
        { id: "a", type: "t" },
        { id: "b", type: "t" },
      ],
      links: [
        { from: "a", to: "b" },
        { from: "b", to: "a" },
      ],
    };
    const doc = buildFlowgramDocument(ir);
    expect(doc.nodes.map((n) => n.id).sort()).toEqual(["a", "b"]);
    for (const n of doc.nodes) {
      expect(typeof n.meta.position.x).toBe("number");
      expect(typeof n.meta.position.y).toBe("number");
    }
    // cyclic edges still produced (both endpoints are known)
    expect(doc.edges).toHaveLength(2);
  });
});

describe("parseTaskGraphIr — full-graph IR + subworkflow", () => {
  // The shape `to_graph_ir()` emits and `entry.py` persists as workflow_source:
  // `{tasks: [{name, task_type, depends_on, subworkflow}], edges: [{source,target,kind}]}`.
  const graphIr = JSON.stringify({
    name: "outer",
    tasks: [
      { name: "items", task_type: "lister", depends_on: [], subworkflow: null },
      {
        name: "sub",
        task_type: "molab.SubWorkflow",
        depends_on: [],
        subworkflow: {
          name: "inner",
          tasks: [
            { name: "load", task_type: "loader", depends_on: [] },
            { name: "scale", task_type: "scaler", depends_on: ["load"] },
          ],
          edges: [{ source: "load", target: "scale", kind: "data" }],
        },
      },
      { name: "collect", task_type: "collector", depends_on: [] },
    ],
    edges: [
      { source: "items", target: "sub", kind: "parallel" },
      { source: "sub", target: "collect", kind: "parallel" },
    ],
  });

  it("accepts the graph-IR shape and carries a SubWorkflow node's inner graph", () => {
    const ir = parseTaskGraphIr(graphIr) as TaskGraphJson;
    expect(ir.task_configs.map((t) => t.id).sort()).toEqual(["collect", "items", "sub"]);
    expect(ir.links).toHaveLength(2);
    const sub = ir.task_configs.find((t) => t.id === "sub");
    expect(sub?.subworkflow?.name).toBe("inner");
    expect(sub?.subworkflow?.task_configs.map((t) => t.id).sort()).toEqual(["load", "scale"]);
    // Plain nodes carry no inner graph.
    expect(ir.task_configs.find((t) => t.id === "items")?.subworkflow).toBeUndefined();
  });

  it("buildFlowgramDocument exposes subworkflow + parallel flag on the node data", () => {
    const ir = parseTaskGraphIr(graphIr) as TaskGraphJson;
    const doc = buildFlowgramDocument(ir);
    const sub = doc.nodes.find((n) => n.id === "sub");
    expect(sub?.data.parallel).toBe(true); // target of a kind="parallel" edge
    expect(sub?.data.subworkflow?.name).toBe("inner");
    const items = doc.nodes.find((n) => n.id === "items");
    expect(items?.data.subworkflow).toBeUndefined();
  });
});

describe("execution status + error propagation", () => {
  // The backend execution workflow.json shape: tasks keyed by `task_id`, each
  // carrying a runtime `status` and (on failure) an `error` message.
  const execWorkflowJson = JSON.stringify({
    task_configs: [
      { task_id: "task_a", task_type: "fn", status: "completed" },
      {
        task_id: "task_b",
        task_type: "fn",
        status: "failed",
        error: "RuntimeError: boom in task_b: x=1",
      },
      { task_id: "task_c", task_type: "fn", status: "pending" },
    ],
    links: [
      { source: "task_a", target: "task_b", status: "failed" },
      { source: "task_b", target: "task_c", status: "failed" },
    ],
  });

  it("carries per-task status + failure error from the execution IR to the node data", () => {
    const ir = parseTaskGraphIr(execWorkflowJson) as TaskGraphJson;
    const b = ir.task_configs.find((t) => t.id === "task_b");
    expect(b?.status).toBe("failed");
    expect(b?.error).toBe("RuntimeError: boom in task_b: x=1");

    const doc = buildFlowgramDocument(ir);
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    expect(byId.get("task_a")?.data.status).toBe("completed");
    expect(byId.get("task_b")?.data.status).toBe("failed");
    expect(byId.get("task_b")?.data.error).toBe("RuntimeError: boom in task_b: x=1");
    expect(byId.get("task_c")?.data.status).toBe("pending");
    // A succeeded/pending node carries no error.
    expect(byId.get("task_a")?.data.error).toBeUndefined();
    expect(byId.get("task_c")?.data.error).toBeUndefined();
  });

  it("keeps the values a task returned", () => {
    const ir = parseTaskGraphIr(
      JSON.stringify({
        task_configs: [
          {
            task_id: "build_fragment",
            task_type: "fn",
            status: "completed",
            outputs: { real_formula: "C9H10Br", pdb: "/tmp/executions/e03/out/mol.pdb" },
          },
        ],
        links: [],
      }),
    );
    expect(ir?.task_configs[0]?.outputs).toEqual({
      real_formula: "C9H10Br",
      pdb: "/tmp/executions/e03/out/mol.pdb",
    });
  });
});

describe("flowgram reverse serializer", () => {
  const tg: TaskGraphJson = {
    name: "demo",
    task_configs: [
      { id: "a", type: "core.constant", position: { x: 0, y: 0 }, config: { value: 1 } },
      { id: "b", type: "core.add", position: { x: 0, y: 140 }, config: {} },
    ],
    links: [{ from: "a", to: "b", kind: "data" }],
  };

  it("round-trips buildFlowgramDocument ∘ reverse on id/type/config/position/edge kind", () => {
    const pickNode = (t: { id: string; type: string; config?: unknown; position?: unknown }) => ({
      id: t.id,
      type: t.type,
      config: t.config ?? {},
      position: t.position,
    });
    const back = flowgramDocToTaskGraphJson(buildFlowgramDocument(tg), tg);
    expect(back.task_configs.map(pickNode)).toEqual(tg.task_configs.map(pickNode));
    expect(back.links.map(({ from, to, kind }) => ({ from, to, kind }))).toEqual([
      { from: "a", to: "b", kind: "data" },
    ]);
  });

  it("taskGraphToWireDocument emits the backend wire field names", () => {
    const wire = taskGraphToWireDocument(tg) as {
      task_configs: Record<string, unknown>[];
      links: Record<string, unknown>[];
      entries: unknown[];
    };
    expect(wire.task_configs[0]).toMatchObject({
      task_id: "a",
      task_type: "core.constant",
      status: "pending",
      position: { x: 0, y: 0 },
    });
    expect(wire.links[0]).toMatchObject({ source: "a", target: "b", kind: "data" });
    expect(wire.entries).toEqual([]);
  });

  it("keeps loop and parallel blocks through an edit, and does not save them as inputs", () => {
    const blocks = {
      name: "blocks",
      entries: ["a"],
      task_configs: ["a", "b", "c", "d"].map((task_id) => ({ task_id, task_type: "t" })),
      links: [{ source: "a", target: "b", kind: "data" }],
      loops: [{ body: ["a"], until: "b", max_iters: 6, on_exit: "c" }],
      parallels: [{ map_over: "b", body: "c", join: "d", max_concurrency: 3 }],
    };
    const graph = parseTaskGraphIr(JSON.stringify(blocks)) as TaskGraphJson;
    const wire = taskGraphToWireDocument(
      flowgramDocToTaskGraphJson(buildFlowgramDocument(graph), graph),
    );
    expect(wire.loops).toEqual(blocks.loops);
    expect(wire.parallels).toEqual(blocks.parallels);
    expect(wire.entries).toEqual(["a"]);
    const links = wire.links as { source: string; target: string }[];
    expect(links.map((link) => [link.source, link.target])).toEqual([["a", "b"]]);
  });
});

describe("readingDocument", () => {
  const graph = parseTaskGraphIr(
    JSON.stringify({
      task_configs: ["melt", "relax", "check", "fan", "work", "join"].map((task_id) => ({
        task_id,
      })),
      links: [
        { source: "melt", target: "relax", kind: "data" },
        { source: "melt", target: "relax", kind: "control" },
        { source: "relax", target: "check", kind: "data" },
        { source: "melt", target: "check", kind: "data" },
      ],
      loops: [{ body: ["relax"], until: "check", max_iters: 6, on_exit: "fan" }],
      parallels: [{ map_over: "fan", body: "work", join: "join", max_concurrency: 3 }],
    }),
  ) as TaskGraphJson;
  const { edges, nodes } = readingDocument(graph);
  const pairs = edges.map((edge) => `${edge.sourceNodeID}>${edge.targetNodeID}`);

  it("draws a pair once, leaves out an implied link, and draws the blocks' links", () => {
    expect([...pairs].sort()).toEqual([
      "check>fan",
      "check>relax",
      "fan>work",
      "melt>relax",
      "relax>check",
      "work>join",
    ]);
  });

  it("sends only the repeating link through the loop ports, on nodes that have them", () => {
    const back = edges.filter((edge) => edge.sourcePortID);
    expect(back.map((edge) => `${edge.sourceNodeID}>${edge.targetNodeID}`)).toEqual([
      "check>relax",
    ]);
    const portsOf = (id: string) => loopPortsOf(nodes.find((node) => node.id === id)?.type ?? "");
    expect(portsOf("check")).toEqual({ out: true, in: false });
    expect(portsOf("relax")).toEqual({ out: false, in: true });
    expect(portsOf("melt")).toEqual({ out: false, in: false });
  });
});
