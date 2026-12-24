/** A serialized workflow on the canvas the web UI ships, and the task picked in it. */

import { Button, makeStyles } from "@fluentui/react-components";
import { CubeRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useMemo, useState } from "react";
import { Fact, PaneSection } from "@/app/components/entity/view";
import { WorkbenchOperationState } from "@/components/workbench";
import { FlowgramCanvas } from "@/plugins/workflow/flowgram-canvas";
import { parseTaskGraphIr, readingDocument } from "@/plugins/workflow/flowgram-document";
import "@/plugins/workflow/side-effects";
import { TaskPane, TaskText } from "@/plugins/workflow/TaskPane";

const useStyles = makeStyles({
  canvas: { flexGrow: 1, minHeight: 0, minWidth: 0, position: "relative" },
});

export const WorkflowPreview = ({
  source,
  onOpenSource,
}: {
  source: string;
  onOpenSource: () => void;
}): JSX.Element => {
  const styles = useStyles();
  const graph = useMemo(() => parseTaskGraphIr(source), [source]);
  const document = useMemo(() => (graph ? readingDocument(graph) : null), [graph]);
  const [selected, setSelected] = useState<string | null>(null);

  if (!graph || !document)
    return (
      <ErrorBar
        sentence="Could not display this workflow."
        explanation="The document does not contain a workflow definition."
      />
    );
  if (document.nodes.length === 0)
    return (
      <WorkbenchOperationState
        kind="empty"
        title="No tasks in this workflow yet"
        action={<Button onClick={onOpenSource}>Open source</Button>}
      />
    );
  // The source can lose the picked task while the preview is open.
  const task = graph.task_configs.find(({ id }) => id === selected);
  return (
    <>
      <div className={styles.canvas}>
        <FlowgramCanvas document={document} onNodeClick={setSelected} />
      </div>
      {task && (
        <TaskPane
          graph={graph}
          taskId={task.id}
          facts={
            <Fact icon={CubeRegular} label="Task type">
              {task.type}
            </Fact>
          }
          text={
            Object.keys(task.config ?? {}).length > 0 && (
              <PaneSection title="Config">
                <TaskText>{JSON.stringify(task.config, null, 2)}</TaskText>
              </PaneSection>
            )
          }
          onSelect={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
};
