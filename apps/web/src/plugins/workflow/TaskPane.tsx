/**
 * What the selected task says, under the graph: its facts and neighbours, the
 * loop or parallel block it belongs to, then whatever text it left.
 */

import { Link, makeStyles, tokens } from "@fluentui/react-components";
import {
  ArrowEnterRegular,
  ArrowExitRegular,
  ArrowRepeatAllRegular,
  type FluentIcon,
} from "@fluentui/react-icons";
import { Fragment, type JSX, type ReactNode } from "react";
import { DetailPane, Fact, FactList } from "@/app/components/entity/view";
import { ui } from "@/lib/ui-tokens";
import { taskPlace } from "./graphFacts";
import type { TaskGraphJson } from "./task-graph-ir";

const useStyles = makeStyles({
  rows: {
    display: "grid",
    gridTemplateColumns: "max-content max-content max-content",
    columnGap: tokens.spacingHorizontalL,
    gridAutoRows: ui.row.regular,
    alignItems: "center",
    justifyContent: "start",
  },
  text: {
    margin: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  number: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
});

/** Rows of up to three short cells: a mark, a name, a number. */
export const TaskRows = ({
  rows,
}: {
  rows: readonly { key: string; mark?: ReactNode; name: ReactNode; value: ReactNode }[];
}): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.rows}>
      {rows.map(({ key, mark, name, value }) => (
        <Fragment key={key}>
          {mark ?? null}
          <span>{name}</span>
          <span className={styles.number}>{value}</span>
          {!mark && <span />}
        </Fragment>
      ))}
    </div>
  );
};

/** Text a task left: an error, the start of its output. */
export const TaskText = ({ children }: { children: string }): JSX.Element => (
  <pre className={useStyles().text}>{children}</pre>
);

const TaskLinks = ({
  icon,
  label,
  tasks,
  onSelect,
}: {
  icon: FluentIcon;
  label: string;
  tasks: readonly string[];
  onSelect: (taskId: string) => void;
}): JSX.Element | null =>
  tasks.length > 0 ? (
    <Fact icon={icon} label={label}>
      {tasks.map((task, index) => (
        <Fragment key={task}>
          {index > 0 && ", "}
          <Link as="button" onClick={() => onSelect(task)}>
            {task}
          </Link>
        </Fragment>
      ))}
    </Fact>
  ) : null;

export const TaskPane = ({
  graph,
  taskId,
  title = taskId,
  aside,
  actions,
  facts,
  block,
  text,
  onSelect,
  onClose,
}: {
  graph: TaskGraphJson;
  taskId: string;
  title?: string;
  aside?: ReactNode;
  actions?: ReactNode;
  /** Facts of the task itself, before its neighbours. */
  facts: ReactNode;
  /** The loop or parallel block, a `PaneSection`. */
  block?: ReactNode;
  /** An error or an output, a `PaneSection`. */
  text?: ReactNode;
  onSelect: (taskId: string) => void;
  onClose: () => void;
}): JSX.Element => {
  const { inputs, next, loop } = taskPlace(graph, taskId);
  const columns = [ui.pane.compact, block ? ui.pane.comfortable : null, "minmax(0, 1fr)"];
  return (
    <DetailPane
      title={title}
      aside={aside}
      actions={actions}
      onClose={onClose}
      height={ui.bottomPane.regular}
      columns={columns.filter(Boolean).join(" ")}
    >
      <FactList>
        {facts}
        <TaskLinks icon={ArrowEnterRegular} label="Input" tasks={inputs} onSelect={onSelect} />
        <TaskLinks icon={ArrowExitRegular} label="Next" tasks={next} onSelect={onSelect} />
        {loop && loop.until !== taskId && (
          <TaskLinks
            icon={ArrowRepeatAllRegular}
            label="Repeats until"
            tasks={[loop.until]}
            onSelect={onSelect}
          />
        )}
      </FactList>
      {block}
      {text}
    </DetailPane>
  );
};
