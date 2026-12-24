/**
 * Deterministic placement of a knowledge map. A document sits one column right
 * of the deepest document it links to, whatever the role, so links point left;
 * the rows of a column follow the height of what they link to. A link that
 * passes a column in between runs in the gap between two of its rows.
 */
import { ui } from "@/lib/ui-tokens";
import { readingRank } from "./knowledgeClass";

export interface MapNode {
  id: string;
  cls: string;
}
export interface KnowledgeMap {
  nodes: MapNode[];
  edges: { from: string; to: string; role: string }[];
}

export interface PlacedNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MAP_NODE_SIZE: { width: number; height: number } = ui.graph.node;
const COLUMN_GAP = ui.graph.columnGap;
const ROW_GAP = ui.graph.rowGap;
const MAX_ROWS = ui.graph.maxRows;

/** Longest chain of links leaving each node; a circle is cut where it closes. */
function depths(map: KnowledgeMap): Map<string, number> {
  const sources = new Map<string, string[]>(map.nodes.map((node) => [node.id, []]));
  for (const edge of map.edges) sources.get(edge.from)?.push(edge.to);
  const done = new Map<string, number>();
  const visit = (id: string, path: ReadonlySet<string>): number => {
    const cached = done.get(id);
    if (cached !== undefined) return cached;
    const open = new Set(path).add(id);
    const depth =
      Math.max(
        -1,
        ...(sources.get(id) ?? [])
          .filter((from) => sources.has(from) && !open.has(from))
          .map((from) => visit(from, open)),
      ) + 1;
    done.set(id, depth);
    return depth;
  };
  for (const node of map.nodes) visit(node.id, new Set());
  return done;
}

const centre = (node: PlacedNode): number => node.y + node.height / 2;

export function layoutKnowledgeMap(map: KnowledgeMap): PlacedNode[] {
  const depth = depths(map);
  const placed = new Map<string, PlacedNode>();
  const heightOf = (node: MapNode): number => {
    const ys = map.edges.flatMap((edge) => {
      const source = edge.from === node.id ? placed.get(edge.to) : undefined;
      return source ? [centre(source)] : [];
    });
    return ys.length === 0 ? 0 : ys.reduce((sum, value) => sum + value, 0) / ys.length;
  };
  const pitch = MAP_NODE_SIZE.height + ROW_GAP;
  const last = Math.max(-1, ...depth.values());
  let x = 0;
  for (let level = 0; level <= last; level += 1) {
    const members = map.nodes
      .filter((node) => depth.get(node.id) === level)
      .map((node, index) => ({ node, index, height: heightOf(node) }))
      .sort(
        (a, b) =>
          a.height - b.height ||
          readingRank(a.node.cls) - readingRank(b.node.cls) ||
          a.index - b.index,
      );
    for (let start = 0; start < members.length; start += MAX_ROWS) {
      const column = members.slice(start, start + MAX_ROWS);
      const top = Math.round(-(column.length * pitch - ROW_GAP) / 2);
      column.forEach(({ node }, row) => {
        placed.set(node.id, { id: node.id, x, y: top + row * pitch, ...MAP_NODE_SIZE });
      });
      x += MAP_NODE_SIZE.width + COLUMN_GAP;
    }
  }
  return map.nodes.flatMap((node) => placed.get(node.id) ?? []);
}

/** Where a link crosses one column: level at `y`, from one side of it to the other. */
export interface Lane {
  enter: number;
  leave: number;
  y: number;
}

/** The gaps a link takes through the columns between its two ends, in its direction. */
export function lanesBetween(
  placed: readonly PlacedNode[],
  from: PlacedNode,
  to: PlacedNode,
): Lane[] {
  const forward = from.x < to.x;
  const [left, right] = forward ? [from, to] : [to, from];
  const columns = [...new Set(placed.map((node) => node.x))]
    .filter((x) => x > left.x && x < right.x)
    .sort((a, b) => (forward ? a - b : b - a));
  return columns.map((x) => {
    const straight = centre(from) + ((x - from.x) / (to.x - from.x)) * (centre(to) - centre(from));
    const rows = placed.filter((node) => node.x === x);
    const gaps = [
      Math.min(...rows.map((node) => node.y)) - ROW_GAP / 2,
      ...rows.map((node) => node.y + node.height + ROW_GAP / 2),
    ];
    const y = gaps.reduce((best, gap) =>
      Math.abs(gap - straight) < Math.abs(best - straight) ? gap : best,
    );
    const far = x + MAP_NODE_SIZE.width;
    return forward ? { enter: x, leave: far, y } : { enter: far, leave: x, y };
  });
}
