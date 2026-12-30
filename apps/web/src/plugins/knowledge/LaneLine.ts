/**
 * A knowledge map link that passes other columns: level through the gaps its
 * lanes name, and a curve across each space between two columns.
 */

import type {
  LinePoint,
  WorkflowLineEntity,
  WorkflowLineRenderContribution,
} from "@flowgram.ai/free-layout-editor";
import { ui } from "@/lib/ui-tokens";
import type { Lane } from "./map-layout";

/** The engine draws a line inside a box padded by this much on every side. */

interface Point {
  x: number;
  y: number;
}
interface Drawn {
  path: string;
  bounds: WorkflowLineEntity["bounds"];
  points: Point[];
}

const boundsOf = (points: readonly Point[]) => {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

export const LANE_LINE = "molab-lane";

export class LaneLine implements WorkflowLineRenderContribution {
  static type = LANE_LINE;
  entity: WorkflowLineEntity;
  private drawn: Drawn | null = null;

  constructor(entity: WorkflowLineEntity) {
    this.entity = entity;
  }

  get path(): string {
    return this.drawn?.path ?? "";
  }

  get bounds(): Drawn["bounds"] {
    return this.drawn?.bounds ?? this.entity.bounds.clone();
  }

  /** The map's lines are not picked, only its nodes. */
  calcDistance(): number {
    return Number.MAX_SAFE_INTEGER;
  }

  update({ fromPos, toPos }: { fromPos: LinePoint; toPos: LinePoint }): void {
    const lanes = (this.entity.lineData as { lanes: Lane[] }).lanes;
    const points: Point[] = [
      fromPos,
      ...lanes.flatMap((lane) => [
        { x: lane.enter, y: lane.y },
        { x: lane.leave, y: lane.y },
      ]),
      toPos,
    ];
    const box = boundsOf(points);
    const at = (point: Point): string =>
      `${point.x - box.x + ui.graph.linePadding} ${point.y - box.y + ui.graph.linePadding}`;
    const path = points.slice(1).reduce(
      (drawn, point, index) => {
        const before = points[index];
        // Even steps cross the space between two columns, odd ones a column.
        if (index % 2 === 1) return `${drawn} L ${at(point)}`;
        const middle = (before.x + point.x) / 2;
        return `${drawn} C ${at({ x: middle, y: before.y })}, ${at({ x: middle, y: point.y })}, ${at(point)}`;
      },
      `M ${at(points[0])}`,
    );
    this.drawn = { path, points, bounds: box as Drawn["bounds"] };
  }
}
