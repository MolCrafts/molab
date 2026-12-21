/**
 * WorkflowFileViewer — preview of a workspace `workflow.json` on the read-only
 * flowgram canvas. Loads the file text, validates it carries per-node /
 * per-link status, then lowers the IR via {@link buildFlowgramDocument}.
 */
import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { workspaceFileTextQueryOptions } from "@/app/state/entityQueries";
import type { RendererProps, SemanticStatus } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { FlowgramCanvas } from "@/components/workflow/flowgram-canvas";
import { buildFlowgramDocument, normalizeTaskGraph } from "@/components/workflow/flowgram-document";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  header: {
    display: "flex",
    height: ui.row.large,
    flex: "none",
    flexDirection: "column",
    justifyContent: "center",
    gap: tokens.spacingHorizontalXS,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  identifier: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    fontVariantNumeric: "tabular-nums",
  },
  content: {
    minHeight: "0",
    flex: "1",
  },
  flowgramCanvas: {
    height: "100%",
  },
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
  const nextDocument = buildFlowgramDocument(
    normalizeTaskGraph(parsed as unknown as Record<string, unknown>),
  );
  return { name: parsed.name, document: nextDocument };
}

export const WorkflowFileViewer = ({ selection }: RendererProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const enabled = selection.objectType === "workspace-file";
  const { data, isPending, error } = useQuery({
    ...workspaceFileTextQueryOptions(selection.objectId),
    enabled,
    select: parsePreview,
  });
  const requestPending = enabled && isPending;
  const document = data?.document;
  return (
    <div className={layoutStyles.column} aria-busy={requestPending}>
      <header className={layoutStyles.header}>
        <p className={layoutStyles.label}>{data?.name ?? "Workflow preview"}</p>
        <p className={layoutStyles.identifier}>{selection.objectId}</p>
      </header>
      <div className={layoutStyles.content}>
        {requestPending ? (
          <WorkbenchOperationState
            kind="loading"
            title="Loading workflow preview…"
            skeletonRows={ui.skeleton.short}
          />
        ) : error ? (
          <ErrorBar sentence="Could not load workflow preview." detail={error.message} />
        ) : document && document.nodes.length > 0 ? (
          <FlowgramCanvas document={document} className={layoutStyles.flowgramCanvas} />
        ) : (
          <WorkbenchOperationState kind="empty" title="No workflow nodes" />
        )}
      </div>
    </div>
  );
};
