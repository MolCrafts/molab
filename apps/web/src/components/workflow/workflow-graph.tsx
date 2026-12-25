import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { ui } from "@/lib/ui-tokens";

/**
 * WorkflowGraph — the inline / plan-preview workflow canvas.
 *
 * Renders a workflow IR as the visual half of an ``exit_plan_mode`` handoff and
 * inside the run "what ran" section: the IR is parsed, lowered to a flowgram
 * free-layout document via {@link buildFlowgramDocument}, and drawn read-only on
 * the same `@flowgram.ai/free-layout-editor` canvas the full viewers use. Node
 * clicks bubble up through the `onNodeClick` prop (RunViewer wires this to the
 * Preview path).
 */

import { type JSX, type ReactNode, useMemo } from "react";
import { FlowgramCanvas } from "@/components/workflow/flowgram-canvas";
import { buildFlowgramDocument, normalizeTaskGraph } from "@/components/workflow/flowgram-document";
import type { TaskGraphJson } from "@/components/workflow/task-graph-ir";

const useLayoutStyles = makeStyles({
  scrollArea: {
    boxSizing: "border-box",
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  caption: {
    marginTop: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorStatusWarningForeground1,
  },
});

interface WorkflowGraphProps {
  emptyAction?: ReactNode;
  ir: TaskGraphJson;
  /** Fixed pixel height, or a CSS height such as `100%`. */
  height?: number | string;
  className?: string;
  /** Called with the task id when a node is clicked. */
  onNodeClick?: (taskId: string) => void;
}

export const WorkflowGraph = ({
  ir,
  height = ui.graph.previewHeight,
  className,
  emptyAction,
  onNodeClick,
}: WorkflowGraphProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // The IR may arrive in backend field names (task_id / source); normalize.
  const normalized = useMemo(
    () => normalizeTaskGraph(ir as unknown as Record<string, unknown>),
    [ir],
  );
  const document = useMemo(() => buildFlowgramDocument(normalized), [normalized]);
  const invalidLinks = useMemo(() => {
    const known = new Set(document.nodes.map((n) => n.id));
    return normalized.links.filter((link) => !(known.has(link.from) && known.has(link.to)));
  }, [normalized, document]);

  if (document.nodes.length === 0) {
    return <EmptyState className={className} title="No workflow tasks" action={emptyAction} />;
  }

  return (
    <div className={className}>
      <div className={layoutStyles.scrollArea} style={{ height }}>
        <FlowgramCanvas document={document} onNodeClick={onNodeClick} />
      </div>
      {invalidLinks.length > 0 && (
        <p className={layoutStyles.caption}>
          {invalidLinks.length} link
          {invalidLinks.length === 1 ? "" : "s"} reference {invalidLinks.length === 1 ? "an" : ""}{" "}
          unknown task {invalidLinks.length === 1 ? "id" : "ids"} and were skipped.
        </p>
      )}
    </div>
  );
};
