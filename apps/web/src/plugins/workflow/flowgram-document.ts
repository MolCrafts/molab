/**
 * flowgram-document — the SOLE forward builder turning the canonical task-graph
 * IR ({@link TaskGraphJson}) into a flowgram free-layout document.
 *
 * This module is pure (no React / no flowgram runtime import) so it can be unit
 * tested and imported by both the canvas components and the data layer without
 * pulling the editor into a node test runner.
 *
 * Document shape (matches `@flowgram.ai/free-layout-editor`'s `WorkflowJSON`):
 *   - node: `{ id, type, meta: { position: { x, y } }, data: { ... } }`
 *   - edge: `{ sourceNodeID, targetNodeID }`
 *
 * Rules:
 *   - one document node per `task_config`;
 *   - one document edge per VALID link (both endpoints known) — links to unknown
 *     ids are dropped;
 *   - when a node lacks an explicit `position`, fall back to a deterministic
 *     layered layout (longest-path level by in-degree);
 *   - cyclic IR never throws — residual nodes still receive a position.
 */

import type {
  EdgeJson,
  LoopJson,
  ParallelJson,
  TaskGraphJson,
  TaskNodeJson,
} from "./task-graph-ir";

export interface FlowgramNodeData extends Record<string, unknown> {
  /** Display title (the task id). */
  title: string;
  /** Secondary line (the task type). */
  subtitle: string;
  taskId: string;
  taskType: string;
  config?: Record<string, unknown>;
  /** Graph role, derived from degree: source = `input`, sink = `output`, else `task`. */
  role: "input" | "output" | "task";
  /** Execution status carried from the IR (`pending` by default). */
  status: string;
  /** Failure message when `status` is `failed` (shown on the node). Absent otherwise. */
  error?: string;
  /**
   * True when this node is the body of a parallel fan-out (the target of a
   * `kind="parallel"` edge) — i.e. a UML expansion region run once per element
   * of its `map_over` collection. Drives the stacked "×N" multiplicity glyph.
   */
  parallel: boolean;
  /**
   * When this node is a `SubWorkflow`, the inner workflow's canonical graph —
   * drives the badge glyph and the read-only drill-down. Absent otherwise.
   */
  subworkflow?: TaskGraphJson;
}

export interface FlowgramNode {
  id: string;
  type: string;
  meta: { position: { x: number; y: number } };
  data: FlowgramNodeData;
}

export interface FlowgramEdge {
  sourceNodeID: string;
  targetNodeID: string;
  sourcePortID?: string;
  targetPortID?: string;
  /** Typed edge kind (data / control / branch / loop / parallel). */
  kind?: string;
  /** Runtime edge status carried from workflow.json. */
  status?: string;
  data?: { status?: string; kind?: string };
}

export interface FlowgramDocument {
  nodes: FlowgramNode[];
  edges: FlowgramEdge[];
}

// Deterministic fallback-layout spacing (top→bottom DAG flow).
const RANK_SEP = 140;
const NODE_SEP = 220;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Parse a serialized workflow IR string (an experiment's `workflow_source` / a
 * run's `workflowSource`, produced by `Workflow.to_dict()`) into the canonical
 * {@link TaskGraphJson}. Returns `null` when the string is absent, not JSON, or
 * not a `{task_configs, links}` payload — so callers fall back to the raw text.
 *
 * The backend emits tasks as `{task_id, task_type, config, ...}` and links as
 * `{source, target, ...}`; this normalizes them to the client IR field names
 * (`id` / `type`, `from` / `to`).
 */
export const parseTaskGraphIr = (source: string | null | undefined): TaskGraphJson | null => {
  if (!source) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  // Accept BOTH IR shapes: the wire IR (`{task_configs, links}`) and the
  // full-graph IR (`{tasks, edges}`, what `to_graph_ir()` emits and `entry.py`
  // persists as `workflow_source`). The latter is what carries `subworkflow`.
  const hasNodes = Array.isArray(parsed.task_configs) || Array.isArray(parsed.tasks);
  const hasEdges = Array.isArray(parsed.links) || Array.isArray(parsed.edges);
  if (!hasNodes || !hasEdges) return null;
  return normalizeTaskGraph(parsed);
};

const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : [];
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const optionalText = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const loopsOf = (raw: Record<string, unknown>): LoopJson[] =>
  records(raw.loops).map((loop) => ({
    until: String(loop.until),
    body: strings(loop.body),
    onExit: String(loop.on_exit),
    maxRounds: Number(loop.max_iters),
    rounds: records(loop.iterations).map((round) => ({
      status: String(round.status),
      startedAt: optionalText(round.started_at),
      finishedAt: optionalText(round.finished_at),
    })),
  }));

const parallelsOf = (raw: Record<string, unknown>): ParallelJson[] =>
  records(raw.parallels).map((parallel) => ({
    mapOver: String(parallel.map_over),
    body: String(parallel.body),
    join: String(parallel.join),
    maxConcurrency: Number(parallel.max_concurrency),
    width: typeof parallel.width === "number" ? parallel.width : null,
    elements: isRecord(parallel.elements)
      ? Object.entries(parallel.elements).map(([status, count]) => ({
          status,
          count: Number(count),
        }))
      : [],
  }));

/** The links a loop and a parallel block stand for; an attempt's journal records only the blocks. */
const blockLinks = (loops: readonly LoopJson[], parallels: readonly ParallelJson[]): EdgeJson[] => [
  ...loops.flatMap(({ until, body, onExit }) => [
    ...(body[0] ? [{ from: until, to: body[0], kind: "loop" }] : []),
    { from: until, to: onExit, kind: "loop" },
  ]),
  ...parallels.flatMap(({ mapOver, body, join }) => [
    { from: mapOver, to: body, kind: "parallel" },
    { from: body, to: join, kind: "parallel" },
  ]),
];

/**
 * Normalize a raw workflow-IR object into a {@link TaskGraphJson}. Tolerant of
 * both IR shapes and both field-name conventions:
 *   - nodes: `task_configs` (wire) or `tasks` (graph IR); id from
 *     `id` / `task_id` / `name`; type from `type` / `task_type`;
 *   - links: `links` (wire) or `edges` (graph IR); endpoints from
 *     `from`/`to` or `source`/`target`.
 * A node's `subworkflow` (the inner graph IR of a `SubWorkflow` node) is
 * recursively normalized so the canvas can drill into it.
 */
export const normalizeTaskGraph = (raw: Record<string, unknown>): TaskGraphJson => {
  const rawTasks = Array.isArray(raw.task_configs)
    ? raw.task_configs
    : Array.isArray(raw.tasks)
      ? raw.tasks
      : [];
  const rawLinks = Array.isArray(raw.links) ? raw.links : Array.isArray(raw.edges) ? raw.edges : [];

  const seeded = isRecord(raw.seeded_from) ? raw.seeded_from : {};
  const task_configs: TaskNodeJson[] = [];
  for (const item of rawTasks) {
    if (!isRecord(item)) continue;
    const id =
      typeof item.id === "string"
        ? item.id
        : typeof item.task_id === "string"
          ? item.task_id
          : typeof item.name === "string"
            ? item.name
            : null;
    if (!id) continue;
    const type =
      typeof item.type === "string"
        ? item.type
        : typeof item.task_type === "string"
          ? item.task_type
          : id;
    const position =
      isRecord(item.position) &&
      typeof item.position.x === "number" &&
      typeof item.position.y === "number"
        ? { x: item.position.x, y: item.position.y }
        : undefined;
    // A SubWorkflow node carries its inner graph IR; normalize it recursively so
    // the canvas can render a read-only drill-down.
    const subworkflow = isRecord(item.subworkflow)
      ? normalizeTaskGraph(item.subworkflow)
      : undefined;
    task_configs.push({
      id,
      type,
      label: typeof item.label === "string" ? item.label : undefined,
      position,
      config: isRecord(item.config) ? item.config : undefined,
      outputs: isRecord(item.outputs) ? item.outputs : undefined,
      status: typeof item.status === "string" ? item.status : undefined,
      startedAt: typeof item.started_at === "string" ? item.started_at : undefined,
      finishedAt: typeof item.finished_at === "string" ? item.finished_at : undefined,
      error: typeof item.error === "string" ? item.error : undefined,
      source: optionalText(item.source),
      reusedFrom:
        optionalText(item.seeded_from) ??
        (isRecord(seeded[id]) ? optionalText(seeded[id].execution_id) : undefined),
      outputPreview: optionalText(item.output_preview),
      subworkflow,
    });
  }

  const links: EdgeJson[] = [];
  for (const item of rawLinks) {
    if (!isRecord(item)) continue;
    const from =
      typeof item.from === "string"
        ? item.from
        : typeof item.source === "string"
          ? item.source
          : null;
    const to =
      typeof item.to === "string" ? item.to : typeof item.target === "string" ? item.target : null;
    if (!from || !to) continue;
    links.push({
      from,
      to,
      kind: typeof item.kind === "string" ? item.kind : undefined,
      status: typeof item.status === "string" ? item.status : undefined,
    });
  }

  const loops = loopsOf(raw);
  const parallels = parallelsOf(raw);
  const missing = blockLinks(loops, parallels).filter(
    (link) =>
      !links.some(
        ({ from, to, kind }) => from === link.from && to === link.to && kind === link.kind,
      ),
  );
  return {
    name: typeof raw.name === "string" ? raw.name : undefined,
    task_configs,
    links: [...links, ...missing],
    loops,
    parallels,
    entries: strings(raw.entries),
    metadata: isRecord(raw.metadata) ? raw.metadata : undefined,
  };
};

/**
 * Deterministic layered layout by longest-path level (in-degree). Cycles leave
 * residual nodes at level 0 — never throws. Returns one position per node id.
 */
const fallbackLayout = (
  ids: string[],
  links: { from: string; to: string }[],
): Map<string, { x: number; y: number }> => {
  const idSet = new Set(ids);
  const adjacency = new Map<string, string[]>(ids.map((id) => [id, []]));
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const link of links) {
    if (!idSet.has(link.from) || !idSet.has(link.to)) continue;
    adjacency.get(link.from)?.push(link.to);
    indegree.set(link.to, (indegree.get(link.to) ?? 0) + 1);
  }

  const level = new Map<string, number>();
  const pending = new Map(indegree);
  const queue = ids.filter((id) => (pending.get(id) ?? 0) === 0);
  for (const id of queue) level.set(id, 0);
  while (queue.length) {
    const id = queue.shift() as string;
    const lv = level.get(id) ?? 0;
    for (const next of adjacency.get(id) ?? []) {
      level.set(next, Math.max(level.get(next) ?? 0, lv + 1));
      pending.set(next, (pending.get(next) ?? 0) - 1);
      if ((pending.get(next) ?? 0) === 0) queue.push(next);
    }
  }

  const perLevel = new Map<number, number>();
  const positions = new Map<string, { x: number; y: number }>();
  for (const id of ids) {
    const lv = level.get(id) ?? 0; // residual (cyclic) nodes stay at level 0
    const col = perLevel.get(lv) ?? 0;
    perLevel.set(lv, col + 1);
    positions.set(id, { x: col * NODE_SEP, y: lv * RANK_SEP });
  }
  return positions;
};

/**
 * Build a flowgram free-layout document from the canonical task-graph IR.
 * Never throws.
 */
export const buildFlowgramDocument = (ir: TaskGraphJson): FlowgramDocument => {
  const tasks = Array.isArray(ir.task_configs) ? ir.task_configs : [];
  const links = Array.isArray(ir.links) ? ir.links : [];

  // Dedup by id (first wins), preserving order.
  const byId = new Map<string, TaskNodeJson>();
  const ids: string[] = [];
  for (const task of tasks) {
    if (typeof task?.id !== "string" || byId.has(task.id)) continue;
    byId.set(task.id, task);
    ids.push(task.id);
  }

  const fallback = fallbackLayout(ids, links);

  // Graph role from degree: a node with no inbound (valid) link is a source
  // `input`, one with no outbound link is a sink `output`, everything else is a
  // `task`. Drives the node shape/colour in the canvas.
  const indeg = new Map<string, number>(ids.map((id) => [id, 0]));
  const outdeg = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const link of links) {
    if (!byId.has(link.from) || !byId.has(link.to)) continue;
    outdeg.set(link.from, (outdeg.get(link.from) ?? 0) + 1);
    indeg.set(link.to, (indeg.get(link.to) ?? 0) + 1);
  }
  const roleOf = (id: string): "input" | "output" | "task" => {
    if ((indeg.get(id) ?? 0) === 0) return "input";
    if ((outdeg.get(id) ?? 0) === 0) return "output";
    return "task";
  };

  // A node is a parallel fan-out body iff a `kind="parallel"` edge points at it
  // (the map_over → body edge). It renders as a UML expansion region (×N).
  const parallelBodies = new Set<string>();
  for (const link of links) {
    if (link.kind === "parallel" && byId.has(link.to)) parallelBodies.add(link.to);
  }

  const nodes: FlowgramNode[] = ids.map((id) => {
    const task = byId.get(id) as TaskNodeJson;
    const position = task.position ?? fallback.get(id) ?? { x: 0, y: 0 };
    return {
      id,
      type: task.type || "task",
      meta: { position: { x: position.x, y: position.y } },
      data: {
        title: id,
        subtitle: task.label ?? task.type ?? id,
        taskId: id,
        taskType: task.type ?? id,
        config: task.config,
        role: roleOf(id),
        status: task.status ?? "pending",
        error: task.error,
        parallel: parallelBodies.has(id),
        subworkflow: task.subworkflow,
      },
    };
  });

  const edges: FlowgramEdge[] = [];
  for (const link of links) {
    if (!byId.has(link.from) || !byId.has(link.to)) continue; // drop invalid links
    edges.push({
      sourceNodeID: link.from,
      targetNodeID: link.to,
      kind: link.kind ?? "data",
      status: link.status ?? "pending",
      data: { kind: link.kind ?? "data", status: link.status ?? "pending" },
    });
  }

  return { nodes, edges };
};

/** Links as a reader needs them: one per pair, without those a longer path already says. */
export const readableLinks = (graph: TaskGraphJson): { forward: EdgeJson[]; back: EdgeJson[] } => {
  const returns = (link: EdgeJson): boolean =>
    (graph.loops ?? []).some((loop) => loop.until === link.from && loop.body[0] === link.to);
  const once = graph.links.filter(
    (link, index) =>
      graph.links.findIndex((other) => other.from === link.from && other.to === link.to) === index,
  );
  const forward = once.filter((link) => !returns(link));
  const next = new Map<string, string[]>();
  for (const { from, to } of forward) next.set(from, [...(next.get(from) ?? []), to]);
  const implied = ({ from, to }: EdgeJson): boolean => {
    const seen = new Set<string>([from]);
    const queue = (next.get(from) ?? []).filter((id) => id !== to);
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      if (id === to) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(...(next.get(id) ?? []));
    }
    return false;
  };
  return { forward: forward.filter((link) => !implied(link)), back: once.filter(returns) };
};

/** Ports a loop leaves from and returns to, under the nodes; the canvas reads them off the type. */
export const LOOP_PORT = "loop";
const LOOP_OUT = "loop-out";
const LOOP_IN = "loop-in";
export const loopPortsOf = (type: string): { out: boolean; in: boolean } => {
  const parts = type.split(":");
  return { out: parts.includes(LOOP_OUT), in: parts.includes(LOOP_IN) };
};

/**
 * The document of a graph that is only read: implied links are left out, and
 * the link that repeats a loop runs under the nodes. Editing uses
 * {@link buildFlowgramDocument}, which keeps every link.
 */
export const readingDocument = (graph: TaskGraphJson): FlowgramDocument => {
  const { forward, back } = readableLinks(graph);
  const document = buildFlowgramDocument({ ...graph, links: [...forward, ...back] });
  const isBack = (edge: FlowgramEdge): boolean =>
    back.some((link) => link.from === edge.sourceNodeID && link.to === edge.targetNodeID);
  return {
    nodes: document.nodes.map((node) => ({
      ...node,
      type: [
        "task",
        back.some((link) => link.from === node.id) ? LOOP_OUT : "",
        back.some((link) => link.to === node.id) ? LOOP_IN : "",
      ]
        .filter(Boolean)
        .join(":"),
    })),
    edges: document.edges.map((edge) =>
      isBack(edge) ? { ...edge, sourcePortID: LOOP_PORT, targetPortID: LOOP_PORT } : edge,
    ),
  };
};

/**
 * Reverse of {@link buildFlowgramDocument}: lower an edited document back to
 * the canonical graph. Loops and parallel blocks are not drawn as nodes, so
 * they come from the graph the edit started from.
 */
export const flowgramDocToTaskGraphJson = (
  doc: FlowgramDocument,
  source: Pick<TaskGraphJson, "name" | "loops" | "parallels" | "entries">,
): TaskGraphJson => ({
  name: source.name,
  loops: source.loops,
  parallels: source.parallels,
  entries: source.entries,
  task_configs: doc.nodes.map((node) => ({
    id: node.id,
    type: node.type,
    position: node.meta.position,
    config: node.data.config ?? {},
  })),
  links: doc.edges.map((edge) => ({
    from: edge.sourceNodeID,
    to: edge.targetNodeID,
    kind: edge.kind,
    status: edge.status,
  })),
});

/**
 * Convert a canonical {@link TaskGraphJson} (client field names: id / type /
 * from / to) into the backend wire-IR document the workflow write-back endpoint
 * (`PUT …/workflow`) validates through `WorkflowCodec.ir_to_spec`
 * (task_id / task_type / source / target / kind).
 */
export const taskGraphToWireDocument = (ir: TaskGraphJson): Record<string, unknown> => ({
  task_configs: ir.task_configs.map((task) => ({
    task_id: task.id,
    task_type: task.type,
    config: task.config ?? {},
    status: "pending",
    ...(task.position ? { position: task.position } : {}),
  })),
  // The loop and parallel blocks below say these links; as links they would read as inputs.
  links: ir.links
    .filter((link) => link.kind !== "loop" && link.kind !== "parallel")
    .map((link) => ({
      source: link.from,
      target: link.to,
      kind: link.kind ?? "data",
      mapping: {},
      status: link.status ?? "pending",
    })),
  entries: ir.entries ?? [],
  loops: (ir.loops ?? []).map(({ until, body, onExit, maxRounds }) => ({
    until,
    body,
    on_exit: onExit,
    max_iters: maxRounds,
  })),
  parallels: (ir.parallels ?? []).map(({ mapOver, body, join, maxConcurrency }) => ({
    map_over: mapOver,
    body,
    join,
    max_concurrency: maxConcurrency,
  })),
  metadata: { label: ir.name ?? null, description: null, tags: [], custom: {} },
});
