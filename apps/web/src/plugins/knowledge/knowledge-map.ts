import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { displayArrow, roleStyles } from "./graph-view";
import { type Lane, lanesBetween, layoutKnowledgeMap } from "./map-layout";
import { buildResearchMap, type ResearchMap } from "./research-map";

/** Project-scoped servers express project and experiment documents relative to the project itself. */
export function isProjectDocument(path: string, projectPath: string | undefined): boolean {
  if (projectPath === undefined) return false;
  if (projectPath === "") return path.startsWith("knowledges/") || path.startsWith("experiments/");
  return path.startsWith(`${projectPath.replace(/\/+$/, "")}/`);
}

/** A project's context includes its own documents and the connected workspace
 * knowledge they rely on (in either direction). Never cross into another
 * project through a shared workspace plan; unlinked workspace notes stay out. */
export const projectKnowledgeMap = (
  graph: KnowledgeGraphResponse,
  projectPath: string | undefined,
) => {
  const local = new Set(
    graph.nodes
      .filter((node) => isProjectDocument(node.relPath, projectPath))
      .map((node) => node.relPath),
  );
  const eligible = new Set(
    graph.nodes
      .filter(
        (node) =>
          local.has(node.relPath) ||
          node.hostPath === "" ||
          (projectPath === "" && /^(?:\.\.\/)+knowledges\/[^/]+$/.test(node.relPath)) ||
          (node.hostPath === undefined && node.relPath.startsWith("knowledges/")),
      )
      .map((node) => node.relPath),
  );
  const neighbours = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (edge.kind !== "document" || !eligible.has(edge.source) || !eligible.has(edge.target))
      continue;
    if (!neighbours.has(edge.source)) neighbours.set(edge.source, new Set());
    if (!neighbours.has(edge.target)) neighbours.set(edge.target, new Set());
    neighbours.get(edge.source)?.add(edge.target);
    neighbours.get(edge.target)?.add(edge.source);
  }
  const ids = new Set(local);
  const queue = [...local];
  for (let index = 0; index < queue.length; index += 1) {
    for (const id of neighbours.get(queue[index]) ?? []) {
      if (ids.has(id)) continue;
      ids.add(id);
      queue.push(id);
    }
  }
  const nodes = graph.nodes
    .filter((node) => ids.has(node.relPath))
    .map((node) => ({ ...node, id: node.relPath }));
  const seen = new Set<string>();
  const edges = graph.edges.flatMap((edge) => {
    const key = JSON.stringify([edge.source, edge.target, edge.role]);
    if (
      edge.kind !== "document" ||
      !ids.has(edge.source) ||
      !ids.has(edge.target) ||
      edge.source === edge.target ||
      seen.has(key)
    )
      return [];
    seen.add(key);
    return [{ from: edge.source, to: edge.target, role: edge.role }];
  });
  return { nodes, edges };
};

/** The research map of one project.
 * References leaving this project stay with their document, never disappear. */
export const projectResearchMap = (
  graph: KnowledgeGraphResponse,
  projectPath: string | undefined,
): ResearchMap => {
  const scope = projectKnowledgeMap(graph, projectPath);
  const ids = new Set(scope.nodes.map((node) => node.id));
  return buildResearchMap(
    { nodes: scope.nodes, edges: graph.edges.filter((edge) => ids.has(edge.source)) },
    new Set(scope.nodes.map((node) => node.cls)),
  );
};

/** What the canvas keeps on a line: which edge it is, its role, and the gaps it runs through. */
export interface MapLineData {
  index: number;
  role: string;
  lanes: Lane[];
}

/** Distinct ports let two roles between the same nodes be drawn and hidden independently. */
export const toResearchGraph = (map: ResearchMap) => {
  const layout = layoutKnowledgeMap(map);
  const placed = new Map(layout.map((node) => [node.id, node]));
  type Port = {
    type: "input" | "output";
    location: "left" | "right";
    portID: string;
    offset: { x: number; y: number };
  };
  const ports = new Map(map.nodes.map((node) => [node.id, new Map<string, Port>()]));
  const addPort = (id: string, type: Port["type"], location: Port["location"], role: string) => {
    const portID = [type, location, role].join("-");
    const y = roleStyles.get(role)?.offset ?? 0;
    ports.get(id)?.set(portID, { type, location, portID, offset: { x: 0, y } });
    return portID;
  };
  const edges = map.edges.flatMap((relation, index) => {
    const { from, to } = displayArrow(relation);
    const source = placed.get(from);
    const target = placed.get(to);
    if (!source || !target) return [];
    return [
      {
        sourceNodeID: from,
        targetNodeID: to,
        sourcePortID: addPort(
          from,
          "output",
          source.x <= target.x ? "right" : "left",
          relation.role,
        ),
        targetPortID: addPort(to, "input", target.x <= source.x ? "right" : "left", relation.role),
        data: {
          index,
          role: relation.role,
          lanes: lanesBetween(layout, source, target),
        } satisfies MapLineData,
      },
    ];
  });
  return {
    nodes: map.nodes.flatMap((node) => {
      const at = placed.get(node.id);
      return at
        ? [
            {
              id: node.id,
              type: "document",
              meta: {
                // The engine places a node by the middle of its top edge.
                position: { x: at.x + at.width / 2, y: at.y },
                defaultPorts: [...(ports.get(node.id)?.values() ?? [])],
              },
              data: node,
            },
          ]
        : [];
    }),
    edges,
  };
};

export interface LineageEntry {
  id: string;
  depth: number;
  /** The preceding document on a shortest provenance path. */
  via: string;
  role: string;
}

/** Origins and dependants follow provenance/revisions only. Evidence and
 * citations remain direct semantic links; they do not imply derivation.
 * Breadth-first traversal chooses shortest paths and terminates on cycles. */
export const knowledgeLineage = (graph: KnowledgeGraphResponse, path: string) => {
  const ids = new Set(graph.nodes.map((node) => node.relPath));
  const outgoing = new Map<string, { id: string; role: string }[]>();
  const incoming = new Map<string, { id: string; role: string }[]>();
  for (const edge of graph.edges) {
    if (
      edge.kind !== "document" ||
      edge.role !== "derived_from" ||
      !ids.has(edge.source) ||
      !ids.has(edge.target)
    )
      continue;
    outgoing.set(edge.source, [
      ...(outgoing.get(edge.source) ?? []),
      { id: edge.target, role: edge.role },
    ]);
    incoming.set(edge.target, [
      ...(incoming.get(edge.target) ?? []),
      { id: edge.source, role: edge.role },
    ]);
  }
  const walk = (adjacency: typeof outgoing): LineageEntry[] => {
    if (!ids.has(path)) return [];
    const seen = new Set([path]);
    const queue = [{ id: path, depth: 0 }];
    const entries: LineageEntry[] = [];
    for (let index = 0; index < queue.length; index += 1) {
      const current = queue[index];
      for (const next of adjacency.get(current.id) ?? []) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        const entry = { ...next, depth: current.depth + 1, via: current.id };
        entries.push(entry);
        queue.push(entry);
      }
    }
    return entries;
  };
  return { ancestors: walk(outgoing), descendants: walk(incoming) };
};
