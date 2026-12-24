import { tokens } from "@fluentui/react-components";
import { plot } from "@/lib/chart-tokens";
import { ROLE_LABELS } from "./documentLinks";
import type { MapEdge, MapNode, ResearchMap } from "./research-map";

export const RELATION_GROUPS = [
  {
    label: "Workflow",
    roles: [
      {
        value: "derived_from",
        label: ROLE_LABELS.derived_from,
        color: tokens.colorPaletteBlueForeground2,
        dash: plot.relation.solid,
        offset: 0,
      },
    ],
  },
  {
    label: "Evidence",
    roles: [
      {
        value: "supports",
        label: ROLE_LABELS.supports,
        color: tokens.colorStatusSuccessForeground1,
        dash: plot.relation.long,
        offset: -plot.relation.near,
      },
      {
        value: "contradicts",
        label: ROLE_LABELS.contradicts,
        color: tokens.colorStatusDangerForeground1,
        dash: plot.relation.mixed,
        offset: plot.relation.near,
      },
    ],
  },
  {
    label: "Citations",
    roles: [
      {
        value: "cites",
        label: ROLE_LABELS.cites,
        color: tokens.colorPaletteGrapeForeground2,
        dash: plot.relation.short,
        offset: -plot.relation.far,
      },
      {
        value: "references",
        label: ROLE_LABELS.references,
        color: tokens.colorNeutralForeground3,
        dash: plot.relation.dots,
        offset: plot.relation.far,
      },
    ],
  },
] as const;
export const RELATION_ROLES: readonly string[] = RELATION_GROUPS.flatMap((group) =>
  group.roles.map((role) => role.value),
);

export const roleStyles = new Map<
  string,
  { label: string; color: string; dash: string; offset: number }
>(RELATION_GROUPS.flatMap((group) => group.roles.map((role) => [role.value, role] as const)));

/** Recorded origins lead to their derived work on the canvas. */
export function displayArrow(edge: MapEdge) {
  return edge.role === "derived_from" ? { from: edge.to, to: edge.from } : edge;
}

export const arrowKey = (edge: MapEdge) => JSON.stringify([edge.from, edge.to, edge.role]);

export interface GraphViewState {
  hiddenClasses: string[];
  hiddenStates: Record<string, string[]>;
  hiddenNodes: string[];
  hiddenArrows: string[];
  /** null includes every role, including roles added by future plugins; [] hides all edges. */
  roles: string[] | null;
  focus: {
    anchor: string;
    direction: "incoming" | "outgoing" | "both";
    depth: 1 | 2 | "all";
  } | null;
}
export const DEFAULT_GRAPH_VIEW: GraphViewState = {
  hiddenClasses: [],
  hiddenStates: {},
  hiddenNodes: [],
  hiddenArrows: [],
  roles: null,
  focus: null,
};
export type HiddenReason = "type" | "state" | "manual" | "scope";

/** Relation traversal precedes node visibility. Hiding an intermediate document
 * never hides its descendants implicitly and never creates a replacement edge. */
export function projectGraphView(map: Pick<ResearchMap, "nodes" | "edges">, view: GraphViewState) {
  const ids = new Set(map.nodes.map((node) => node.id));
  const hiddenArrows = new Set(view.hiddenArrows);
  const edges = map.edges.filter(
    (edge) =>
      !hiddenArrows.has(arrowKey(edge)) &&
      ids.has(edge.from) &&
      ids.has(edge.to) &&
      (view.roles === null || view.roles.includes(edge.role)),
  );
  const focus = view.focus && ids.has(view.focus.anchor) ? view.focus : null;
  const scope = focus ? new Set([focus.anchor]) : ids;
  if (focus) {
    const neighbours = new Map<string, Set<string>>();
    for (const relation of edges) {
      const edge = displayArrow(relation);
      for (const [from, to] of [
        ...(focus.direction !== "incoming" ? [[edge.from, edge.to]] : []),
        ...(focus.direction !== "outgoing" ? [[edge.to, edge.from]] : []),
      ]) {
        if (!neighbours.has(from)) neighbours.set(from, new Set());
        neighbours.get(from)?.add(to);
      }
    }
    const queue = [{ id: focus.anchor, depth: 0 }];
    for (let index = 0; index < queue.length; index += 1) {
      const current = queue[index];
      if (focus.depth !== "all" && current.depth >= focus.depth) continue;
      for (const id of neighbours.get(current.id) ?? []) {
        if (scope.has(id)) continue;
        scope.add(id);
        queue.push({ id, depth: current.depth + 1 });
      }
    }
  }
  const visible = new Set<string>();
  const hidden = new Map<string, HiddenReason[]>();
  for (const node of map.nodes) {
    const reasons: HiddenReason[] = [];
    if (node.id !== focus?.anchor) {
      if (view.hiddenClasses.includes(node.cls)) reasons.push("type");
      if (node.state && view.hiddenStates[node.cls]?.includes(node.state)) reasons.push("state");
      if (view.hiddenNodes.includes(node.id)) reasons.push("manual");
      if (!scope.has(node.id)) reasons.push("scope");
    }
    if (reasons.length) hidden.set(node.id, reasons);
    else visible.add(node.id);
  }
  return {
    visible,
    hidden,
    edges: edges.filter((edge) => visible.has(edge.from) && visible.has(edge.to)),
  };
}

/** Explicit search recovery changes only the conditions hiding this result. */
export function revealGraphNode(
  map: Pick<ResearchMap, "nodes" | "edges">,
  view: GraphViewState,
  node: MapNode,
): GraphViewState {
  const reasons = projectGraphView(map, view).hidden.get(node.id) ?? [];
  if (!reasons.length) return view;
  const state = node.state;
  return {
    ...view,
    hiddenClasses: view.hiddenClasses.filter((cls) => cls !== node.cls),
    hiddenStates: {
      ...view.hiddenStates,
      [node.cls]: (view.hiddenStates[node.cls] ?? []).filter((value) => value !== state),
    },
    hiddenNodes: view.hiddenNodes.filter((id) => id !== node.id),
    focus: reasons.includes("scope") ? null : view.focus,
  };
}
