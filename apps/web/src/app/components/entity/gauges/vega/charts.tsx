// ─────────────────────────────────────────────────────────────────────────────
// Charts of plain points (no run rows): each turns them into its named dataset
// and reports a picked mark by its key.
// ─────────────────────────────────────────────────────────────────────────────

import { type JSX, useMemo } from "react";
import { useStatusColors } from "@/app/status/useStatusColors";
import { CHART_GROUPS, type ChartGroupId, type StatusCounts } from "@/app/status/vocabulary";
import {
  CLOCK_AXIS,
  CLOCK_ROW,
  STATUS_BAR_HEIGHT,
  statusBarSpec,
  taskClockSpec,
} from "./chartSpecs";
import { OverviewChart } from "./OverviewChart";

interface StatusGroup {
  label: string;
  counts: StatusCounts;
}

type Colors = Record<ChartGroupId, string>;

const paint = (colors: Colors, status: ChartGroupId | null): string =>
  status ? colors[status] : "transparent";

const statusRows = ({ label: name, counts }: StatusGroup, colors: Colors) =>
  CHART_GROUPS.map(({ id: status, outline, label }, sorder) => ({
    key: status,
    sorder,
    count: counts[status],
    color: paint(colors, status),
    outline,
    tip: `${name} · ${label}: ${counts[status]} of ${counts.total}`,
  })).filter((row) => row.count > 0);

/** One group's composition as a single bar (Preview width). */
export const StatusBar = ({ group, label }: { group: StatusGroup; label: string }): JSX.Element => {
  const colors = useStatusColors();
  const data = useMemo(() => ({ mix: statusRows(group, colors) }), [group, colors]);
  if (!group.counts.total) return <span>No attempts recorded.</span>;
  return (
    <OverviewChart
      label={label}
      spec={statusBarSpec}
      specKey="status-bar"
      data={data}
      height={STATUS_BAR_HEIGHT}
    />
  );
};

// ── Tasks on a clock ─────────────────────────────────────────────────────────

export interface ClockTask {
  key: string;
  start: number | null;
  /** Null while it runs, or when it never started. */
  end: number | null;
  status: ChartGroupId | null;
  /** Drawn in place of a bar when the task never started. */
  note: string | null;
  tip: string;
}

/** The status that earns an end mark: an ending that is not a success. */
const ENDING_MARKS: ReadonlySet<ChartGroupId> = new Set(["failed", "interrupted", "cancelled"]);

export const TaskClockChart = ({
  tasks,
  label,
  onPick,
}: {
  tasks: readonly ClockTask[];
  label: string;
  onPick?: (key: string) => void;
}): JSX.Element => {
  const colors = useStatusColors();
  const now = useMemo(() => Date.now(), []);
  const starts = tasks.flatMap((task) => (task.start === null ? [] : [task.start]));
  const from = starts.length > 0 ? Math.min(...starts) : now - 60_000;
  const live = tasks.some((task) => task.start !== null && task.end === null);
  const last = Math.max(
    from + 1,
    ...tasks.map((task) => task.end ?? (task.start === null ? from : now)),
  );
  const window = { from, to: live ? Math.max(now, last) : last };
  const data = useMemo(() => {
    let anchor = from;
    return {
      tasks: tasks.map((task, order) => {
        const bar = task.start !== null;
        const end = bar ? Math.max(task.end ?? now, (task.start ?? 0) + 1) : null;
        const row = {
          key: task.key,
          order,
          bar,
          live: bar && task.end === null,
          start: task.start,
          end,
          anchor,
          note: task.note ?? "",
          mark:
            bar && task.end !== null && task.status && ENDING_MARKS.has(task.status)
              ? paint(colors, task.status)
              : null,
          tip: task.tip,
        };
        if (end !== null) anchor = end;
        return row;
      }),
    };
  }, [tasks, colors, now, from]);
  return (
    <OverviewChart
      label={label}
      spec={(palette) => taskClockSpec(palette, tasks.length, window)}
      specKey={`clock:${tasks.length}:${window.from}:${window.to}`}
      data={data}
      height={Math.max(1, tasks.length) * CLOCK_ROW + CLOCK_AXIS}
      onPick={onPick}
    />
  );
};
