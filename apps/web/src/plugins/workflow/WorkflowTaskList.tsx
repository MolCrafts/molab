import { Button, makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * The workflow as a list (Figma L06-8, decision 8): on a phone the canvas is
 * too small to read, so the tasks come in run order — name, type, and what
 * each runs after. A tap previews the task definition (L12).
 */

import { ChevronRightRegular, FlowRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import type { TaskGraphJson } from "./task-graph-ir";

const useLayoutStyles = makeStyles({
  tasksInRunOrder: {
    height: "100%",
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalL,
  },
  li: {
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  row: {
    display: "flex",
    minHeight: ui.row.spacious,
    width: "100%",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    textAlign: "left",
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  detail: {
    minWidth: "0",
    flex: "1",
  },
  label: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  identifier: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

export interface OrderedTask {
  id: string;
  type: string;
  after: string[];
}

/**
 * Tasks in dependency order, one level at a time. A loop has no order: its tasks
 * follow in the graph's own order, so nothing is dropped.
 */
export const taskOrder = (graph: TaskGraphJson): OrderedTask[] => {
  const ids = graph.task_configs.map((task) => task.id);
  const after = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const link of graph.links) {
    const list = after.get(link.to);
    if (list && ids.includes(link.from) && !list.includes(link.from)) list.push(link.from);
  }
  // Level by level, so tasks at the same depth keep the graph's own order.
  const placed: string[] = [];
  const done = new Set<string>();
  for (;;) {
    const level = ids.filter(
      (id) => !done.has(id) && (after.get(id) ?? []).every((dep) => done.has(dep)),
    );
    if (level.length === 0) break;
    for (const id of level) {
      placed.push(id);
      done.add(id);
    }
  }
  const rest = ids.filter((id) => !done.has(id));
  const typeOf = new Map(graph.task_configs.map((task) => [task.id, task.type]));
  return [...placed, ...rest].map((id) => ({
    id,
    type: typeOf.get(id) ?? "",
    after: after.get(id) ?? [],
  }));
};

export const WorkflowTaskList = ({
  graph,
  onPreview,
}: {
  graph: TaskGraphJson;
  onPreview: (taskId: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ol aria-label="Tasks in run order" className={layoutStyles.tasksInRunOrder}>
      {taskOrder(graph).map((task) => (
        <li key={task.id} className={layoutStyles.li}>
          <Button
            appearance="transparent"
            type="button"
            onClick={() => onPreview(task.id)}
            className={layoutStyles.row}
          >
            <FlowRegular aria-hidden className={layoutStyles.icon} />
            <span className={layoutStyles.detail}>
              <span className={layoutStyles.label}>{task.id}</span>
              <span className={layoutStyles.identifier}>
                {task.type}
                {task.after.length > 0 ? ` · after ${task.after.join(", ")}` : ""}
              </span>
            </span>
            <ChevronRightRegular aria-hidden className={layoutStyles.icon} />
          </Button>
        </li>
      ))}
    </ol>
  );
};
