/**
 * WorkflowFileViewer — preview of a workspace `workflow.json` on the read-only
 * flowgram canvas. Loads the file text, validates it carries per-node /
 * per-link status, then lowers the IR via {@link readingDocument}.
 */
import { Body1Strong, makeStyles } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useState } from "react";
import { Muted, View, ViewBar } from "@/app/components/entity/view";
import { ZoomTools } from "@/app/components/entity/ZoomTools";
import { workspaceFileTextQueryOptions } from "@/app/state/entityQueries";
import type { RendererProps, SemanticStatus } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { ui } from "@/lib/ui-tokens";
import { type CanvasTools, FlowgramCanvas } from "./flowgram-canvas";
import { normalizeTaskGraph, readingDocument } from "./flowgram-document";

const useStyles = makeStyles({
  canvas: { flexGrow: 1, minHeight: 0, minWidth: 0, position: "relative" },
});

interface WorkflowFileNode {
  task_id: string;
  task_type: string;
  config: Record<string, unknown>;
  status: SemanticStatus;
}

interface WorkflowFileLink {
  source: string;
  target: string;
  status: SemanticStatus;
}

type ProgressStatus = "pending" | "running" | "completed" | "failed";

interface WorkflowFilePayload {
  workflow_hash?: string;
  name?: string | null;
  task_configs: WorkflowFileNode[];
  links: WorkflowFileLink[];
  loops: Array<{
    until: string;
    body: string[];
    max_iters: number;
    on_exit: string;
    iterations: Array<{
      index: number;
      status: ProgressStatus;
      route: string | null;
      forced_exit: boolean;
      started_at: string;
      finished_at: string | null;
      tasks: Record<string, ProgressStatus | "skipped">;
    }>;
  }>;
  parallels: Array<{
    body: string;
    map_over: string;
    join: string;
    max_concurrency: number;
    width: number | null;
    elements: Record<ProgressStatus, number>;
  }>;
}

function parsePreview(content: string) {
  const parsed = JSON.parse(content) as WorkflowFilePayload;
  if (!parsed.task_configs || !parsed.links) {
    throw new Error("Invalid workflow.json payload");
  }
  const missingTaskStatus = parsed.task_configs.some((task) => !task.status);
  const missingLinkStatus = parsed.links.some((link) => !link.status);
  if (missingTaskStatus || missingLinkStatus) {
    throw new Error("workflow.json is missing status fields for nodes or links");
  }
  return {
    name: parsed.name,
    document: readingDocument(normalizeTaskGraph(parsed as unknown as Record<string, unknown>)),
  };
}

export const WorkflowFileViewer = ({ selection }: RendererProps): JSX.Element => {
  const styles = useStyles();
  const [tools, setTools] = useState<CanvasTools | null>(null);
  const enabled = selection.objectType === "workspace-file";
  const { data, isPending, error } = useQuery({
    ...workspaceFileTextQueryOptions(selection.objectId),
    enabled,
    select: parsePreview,
  });
  const requestPending = enabled && isPending;
  const document = data?.document;
  return (
    <View>
      <ViewBar label="Workflow" end={<ZoomTools tools={tools} />}>
        <Body1Strong>{data?.name ?? "Workflow"}</Body1Strong>
        <Muted>{selection.objectId}</Muted>
      </ViewBar>
      {requestPending ? (
        <WorkbenchOperationState
          kind="loading"
          title="Loading workflow preview…"
          skeletonRows={ui.skeleton.short}
        />
      ) : error ? (
        <ErrorBar sentence="Could not load workflow preview." detail={error.message} />
      ) : document && document.nodes.length > 0 ? (
        <div className={styles.canvas}>
          <FlowgramCanvas document={document} onTools={setTools} />
        </div>
      ) : (
        <WorkbenchOperationState kind="empty" title="No workflow nodes" />
      )}
    </View>
  );
};
