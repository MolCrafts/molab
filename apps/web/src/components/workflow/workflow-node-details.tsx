/**
 * WorkflowNodeDetails — a self-contained, read-only detail surface for one
 * task node of the canonical {@link TaskGraphJson} IR.
 *
 * Unlike the app's `WorkflowInspector` (which reads the workspace snapshot /
 * selection store), this component is pure: it takes a plain {@link TaskNodeJson}
 * (or `null`) and renders its id / type / status / static config.
 */
import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { NodeInspector, NodeInspectorRow, NodeInspectorSection } from "@/components/workbench";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import type { TaskNodeJson } from "@/components/workflow/task-graph-ir";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  content: {
    maxHeight: ui.measure.small,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  pre: {
    padding: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
});

export interface WorkflowNodeDetailsProps {
  /** The selected task node, or `null` when nothing is selected. */
  node: TaskNodeJson | null;
  className?: string;
}

export const WorkflowNodeDetails = ({ node, className }: WorkflowNodeDetailsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const hasConfig = node?.config && Object.keys(node.config).length > 0;

  if (!node) {
    return (
      <NodeInspector
        className={className}
        title="Node"
        empty
        emptyHint="Select a node to inspect it."
      />
    );
  }

  return (
    <NodeInspector
      className={className}
      title={node.label ?? node.id}
      subtitle={node.type}
      identity={node.id}
      status={node.status ?? "pending"}
      footer={node.status ? <StatusBadge status={node.status} /> : undefined}
    >
      <NodeInspectorSection title="Identity">
        <NodeInspectorRow label="Node" value={node.label ?? node.id} />
        <NodeInspectorRow label="Node ID" value={node.id} mono />
        <NodeInspectorRow label="Type" value={node.type} mono />
      </NodeInspectorSection>
      {hasConfig && (
        <NodeInspectorSection title="Config">
          <div className={layoutStyles.content}>
            <pre className={layoutStyles.pre}>{JSON.stringify(node.config, null, 2)}</pre>
          </div>
        </NodeInspectorSection>
      )}
    </NodeInspector>
  );
};
