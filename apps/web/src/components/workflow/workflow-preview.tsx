import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useMemo, useState } from "react";
import { parseTaskGraphIr } from "@/components/workflow/flowgram-document";
import { WorkflowGraph } from "@/components/workflow/workflow-graph";
import { WorkflowNodeDetails } from "@/components/workflow/workflow-node-details";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  row: {
    height: "100%",
    display: "flex",
    gap: tokens.spacingHorizontalM,
  },
  workflowGraph: {
    minWidth: "0",
    flex: "1",
  },
  scrollArea: {
    width: ui.measure.field,
    flexShrink: "0",
    overflow: "auto",
  },
});

/** Show a serialized workflow in the webview and inspect its selected node. */
export const WorkflowPreview = ({
  source,
  onOpenSource,
}: {
  source: string;
  onOpenSource: () => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const graph = useMemo(() => parseTaskGraphIr(source), [source]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedNode = useMemo(
    () => graph?.task_configs.find((task) => task.id === selectedId) ?? null,
    [graph, selectedId],
  );

  if (!graph) {
    return (
      <ErrorBar
        sentence="Could not display this workflow."
        explanation="The document does not contain a workflow definition."
      />
    );
  }

  return (
    <div className={layoutStyles.row}>
      <WorkflowGraph
        emptyAction={<Button onClick={onOpenSource}>Open source</Button>}
        ir={graph}
        height="100%"
        onNodeClick={setSelectedId}
        className={layoutStyles.workflowGraph}
      />
      <div className={layoutStyles.scrollArea}>
        <WorkflowNodeDetails node={selectedNode} />
      </div>
    </div>
  );
};
