import { Button, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import {
  AddRegular,
  ArrowSyncRegular,
  BeakerRegular,
  CloudOffRegular,
  CopyRegular,
  CubeMultipleRegular,
  FlowRegular,
  FolderOpenRegular,
  FolderRegular,
  OpenRegular,
  PlayCircleRegular,
} from "@fluentui/react-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import { experimentsApi, projectsApi, workspaceApi, workspacesApi } from "@/api";
import { ApiError } from "@/api/generated";
import { usePermissions } from "@/app/auth";
import {
  itemFromExperiment,
  itemFromProject,
  itemFromRunSummary,
  useCompareSet,
} from "@/app/compare";
import { isSubtreeLoaded, siblingRunItems } from "@/app/compare/expandToRuns";
import { itemKey, parseItemKey } from "@/app/compare/types";
import { AddWorkspaceDialog } from "@/app/components/AddWorkspaceDialog";
import { CreateExperimentDialog } from "@/app/components/CreateExperimentDialog";
import { CreateProjectDialog } from "@/app/components/CreateProjectDialog";
import { CreateRunDialog } from "@/app/components/CreateRunDialog";
import { EMPTY_COPY } from "@/app/components/entity";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { buildRunListActions } from "@/app/entities/runListActions";
import type { NavigationExplorerProps } from "@/app/navigation/sections";
import { type TreeNode, type TreeNodeAction, TreeView } from "@/app/panels/TreeView";
import { prefetchRenderer } from "@/app/renderers/lazyRenderers";
import { defaultExecutionId } from "@/app/renderers/useRunViewer";
import { runPresentationStatus } from "@/app/runs/projections";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { workspaceRunsQueryOptions } from "@/app/runs/useWorkspaceRuns";
import { experimentWorkflowLabel } from "@/app/state/api";
import { executionOutputsQueryOptions } from "@/app/state/entityQueries";
import {
  ATTENTION_GROUPS,
  needsAttention,
  type StatusKey,
  treeRollup,
} from "@/app/status/vocabulary";
import type {
  ExperimentSummary,
  ObjectView,
  ProjectSummary,
  RunSummary,
  Selection,
  SemanticStatus,
  ServedWorkspaceSummary,
  WorkspaceSnapshot,
} from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { LeftExplorer } from "@/components/layout/ExplorerShell";
import { toast } from "@/components/ui/toast";
import { ProblemIcon, StatusIcon } from "@/components/workbench/StatusBadge";
import { countLabel } from "@/lib/count-label";
import { buildTreeRowLabel, runJobId, sharedSystemPrefix } from "@/lib/format";
import { getWorkspaceFs } from "@/lib/workspace-fs";
import {
  formatQualifiedPath,
  type PathDisplayContext,
  runWorkspaceRelativePath,
  shortWorkspaceLabel,
} from "@/lib/workspace-path";

const useLayoutStyles = makeStyles({
  empty: { padding: tokens.spacingHorizontalM },
  code: {
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: "4px",
    paddingBlock: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
  projectsExplorerIcon: {
    width: "16px",
    height: "16px",
  },
});

const errorDetail = (error: unknown): string => {
  if (error instanceof ApiError) {
    const detail = (error.body as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string" && detail) return detail;
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
};

/** A collapsed container shows only Failed > Interrupted > Running > Queued (vocabulary `treeRollup`). */
const treeStatusGlyph = (status: SemanticStatus): ReactNode => {
  const shown = treeRollup([status]);
  return shown ? <StatusIcon status={shown} /> : undefined;
};

/**
 * The roll-up a collapsed project or experiment shows, from the run inventory:
 * a failed or interrupted run counts only while it is open (owner decision 4),
 * so the tree badge, Needs attention and the status bar agree; "none" marks an
 * experiment with no run.
 */
export interface TreeRollups {
  project: (projectId: string) => StatusKey | null | undefined;
  /** "none" when the inventory holds no run of the experiment. */
  experiment: (experimentId: string) => StatusKey | "none" | null;
}

export const treeRollupsOf = (rows: readonly WorkspaceRunRow[]): TreeRollups => {
  const byProject = new Map<string, (string | null)[]>();
  const byExperiment = new Map<string, (string | null)[]>();
  for (const run of rows) {
    const status = runPresentationStatus(run);
    const shown =
      (ATTENTION_GROUPS as readonly string[]).includes(status) &&
      !needsAttention(status, run.attention)
        ? null
        : status;
    byProject.set(run.projectId, [...(byProject.get(run.projectId) ?? []), shown]);
    byExperiment.set(run.experimentId, [...(byExperiment.get(run.experimentId) ?? []), shown]);
  }
  return {
    project: (id) => (byProject.has(id) ? treeRollup(byProject.get(id) ?? []) : undefined),
    experiment: (id) => (byExperiment.has(id) ? treeRollup(byExperiment.get(id) ?? []) : "none"),
  };
};

const rollupGlyph = (status: StatusKey | null | undefined, fallback: ReactNode): ReactNode =>
  status === undefined ? fallback : status === null ? undefined : <StatusIcon status={status} />;

const kindOf = (run: RunSummary): string =>
  typeof run.parameters?.kind === "string" ? run.parameters.kind : "";
const systemOf = (run: RunSummary): string | null =>
  typeof run.parameters?.system === "string" ? run.parameters.system : null;
const NATURAL = new Intl.Collator(undefined, { numeric: true });

/**
 * An experiment's runs as tree rows: grouped under one header per kind
 * ("teacher-md 4"), each row its system and step limit with the shared system
 * prefix dropped ("dp25_n4 · 500k") and its job id beside it. Runs that name
 * no kind (sweeps, cells) are rows of their own.
 */
const runChildren = (
  runs: readonly RunSummary[],
  rowOf: (run: RunSummary, prefix: string) => TreeNode,
  headerIdPrefix: string,
): TreeNode[] => {
  const prefix = sharedSystemPrefix(runs.map(systemOf));
  const ordered = [...runs].sort(
    (left, right) =>
      NATURAL.compare(systemOf(left) ?? "", systemOf(right) ?? "") ||
      NATURAL.compare(runLabel(left), runLabel(right)) ||
      NATURAL.compare(runJobId(left.parameters), runJobId(right.parameters)),
  );
  const kinds = [...new Set(ordered.map(kindOf).filter(Boolean))].sort(NATURAL.compare);
  if (kinds.length === 0) return ordered.map((run) => rowOf(run, prefix));
  return [
    ...kinds.map((kind): TreeNode => {
      const members = ordered.filter((run) => kindOf(run) === kind);
      return {
        id: `${headerIdPrefix}${kind}`,
        label: kind,
        count: members.length,
        strong: true,
        children: members.map((run) => rowOf(run, prefix)),
      };
    }),
    ...ordered.filter((run) => !kindOf(run)).map((run) => rowOf(run, prefix)),
  ];
};

const copyText = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    console.warn("Failed to copy to clipboard:", error);
  }
};

const itemFromSelectionKey = (
  snapshot: WorkspaceSnapshot,
  key: string,
  fallbackKey: string,
  fallbackLabel: string,
) => {
  const ref = parseItemKey(key);
  if (!ref) return null;
  const workspace =
    snapshot.workspaces.find((ws) => ws.key === ref.workspaceKey) ??
    snapshot.workspaces.find((ws) => ws.active) ??
    snapshot.workspaces[0];
  const workspaceLabel = workspace?.label ?? fallbackLabel;
  const workspaceKey = ref.workspaceKey || fallbackKey;
  if (ref.kind === "project") {
    const project = snapshot.projects.find((row) => row.id === ref.projectId);
    if (!project) return null;
    return itemFromProject(project, { key: workspaceKey, label: workspaceLabel });
  }
  if (ref.kind === "experiment") {
    const experiment = snapshot.experiments.find((row) => row.id === ref.experimentId);
    const project = snapshot.projects.find((row) => row.id === ref.projectId);
    if (!experiment || !project) return null;
    return itemFromExperiment(
      experiment,
      { key: workspaceKey, label: workspaceLabel },
      project.name,
    );
  }
  const run = snapshot.runs.find((row) => row.id === ref.runId);
  const experiment = snapshot.experiments.find((row) => row.id === ref.experimentId);
  const project = snapshot.projects.find((row) => row.id === ref.projectId);
  if (!run || !experiment || !project) return null;
  return itemFromRunSummary(run, {
    workspaceKey,
    workspaceLabel,
    projectName: project.name,
    experimentName: experiment.name,
  });
};

export interface ProjectTreeActions {
  onSelect: (selection: Selection) => void;
  onCreateExperiment: (projectId: string) => void;
  onCreateRun: (experimentId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onDeleteExperiment: (experiment: ExperimentSummary) => void;
  onOpenRunView: (run: RunSummary, view?: ObjectView) => void;
  onCopyText: (text: string) => void;
  /** Qualify absolute / host-remote paths for Copy path. */
  pathContext: PathDisplayContext;
  onRefresh: () => void;
  /** Open create-project dialog (workspace root context menu). */
  onCreateProject?: () => void;
  /** VS Code "Add Folder to Workspace" (blank-area / root menu). */
  onAddWorkspace?: () => void;
  /** Lazy-load experiments when a project row expands. */
  onExpandProject?: (projectId: string) => void;
  /** Lazy-load runs when an experiment row expands. */
  onExpandExperiment?: (projectId: string, experimentId: string) => void;
  /** Hover/focus: warm the viewer chunk and any extra queries. */
  onIntentProject?: (projectId: string) => void;
  onIntentExperiment?: (projectId: string, experimentId: string) => void;
  onIntentRun?: (run: RunSummary) => void;
  isProjectExpanded?: (projectId: string) => boolean;
  isExperimentExpanded?: (projectId: string, experimentId: string) => boolean;
  /** Role denial tip for mutating tree actions (null = allowed). */
  writeDeniedReason?: string | null;
  /** Served-workspace key stamped onto bag identities. */
  workspaceKey: string;
  workspaceLabel: string;
  /** Open-set roll-ups from the run inventory; absent, the snapshot's statuses are used. */
  rollups?: TreeRollups;
}

const gateTreeWrite = (
  action: TreeNodeAction,
  writeDeniedReason: string | null | undefined,
): TreeNodeAction => {
  if (!writeDeniedReason) return action;
  return { ...action, disabled: true, title: writeDeniedReason };
};

const buildRunActions = (run: RunSummary, actions: ProjectTreeActions): TreeNodeAction[] =>
  buildRunListActions(run, {
    copyId: (r) => actions.onCopyText(r.id),
    copyPath: (r) =>
      actions.onCopyText(formatQualifiedPath(runWorkspaceRelativePath(r), actions.pathContext)),
  }).map((action) => ({
    id: action.id,
    label: action.label,
    icon: action.icon,
    disabled: action.disabled,
    destructive: action.destructive,
    separatorBefore: action.separatorBefore,
    title: action.title,
    onSelect: action.onSelect,
  }));

export const buildProjectNodes = (
  snapshot: WorkspaceSnapshot,
  actions: ProjectTreeActions,
  searchQuery: string,
  projectsOverride?: ProjectSummary[],
): TreeNode[] => {
  const lowerQuery = searchQuery.toLowerCase().trim();

  const hierarchy = (projectsOverride ?? snapshot.projects).map((project) => ({
    ...project,
    experiments: snapshot.experiments
      .filter((experiment) => experiment.projectId === project.id)
      .map((experiment) => ({
        ...experiment,
        runs: snapshot.runs.filter((run) => run.experimentId === experiment.id),
      })),
  }));

  const filtered = hierarchy.filter((project) => {
    if (!lowerQuery) return true;
    return (
      project.name.toLowerCase().includes(lowerQuery) ||
      project.summary.toLowerCase().includes(lowerQuery) ||
      project.experiments.some(
        (experiment) =>
          experiment.name.toLowerCase().includes(lowerQuery) ||
          experiment.summary.toLowerCase().includes(lowerQuery) ||
          experiment.runs.some(
            (run) =>
              runLabel(run).toLowerCase().includes(lowerQuery) ||
              run.name.toLowerCase().includes(lowerQuery) ||
              run.id.toLowerCase().includes(lowerQuery) ||
              run.summary.toLowerCase().includes(lowerQuery),
          ),
      )
    );
  });

  return filtered.map((project) => {
    const projectExpanded =
      actions.isProjectExpanded?.(project.id) ?? project.experiments.length > 0;
    const expCount = projectExpanded
      ? project.experiments.length
      : (project.experimentCount ?? project.experiments.length);
    const workspaceKey = project.workspaceKey ?? actions.workspaceKey;
    return {
      id: project.id,
      selectionKey: itemKey({ kind: "project", workspaceKey, projectId: project.id }),
      label: project.name,
      preview: { kind: "project", projectId: project.id },
      hoverTitle:
        projectExpanded || project.experimentCount != null
          ? `${project.name} · ${countLabel(expCount, "experiment")}`
          : project.name,
      icon: CubeMultipleRegular,
      iconColor: tokens.colorNeutralForeground2,
      rollup: rollupGlyph(actions.rollups?.project(project.id), treeStatusGlyph(project.status)),
      onPrefetch: () => {
        if (!actions.pathContext.workspace?.isRemote) actions.onExpandProject?.(project.id);
        actions.onIntentProject?.(project.id);
      },
      onSelect: () => {
        actions.onExpandProject?.(project.id);
        actions.onSelect({ objectType: "project", objectId: project.id });
      },
      actions: [
        {
          id: "open",
          label: "Open",
          icon: OpenRegular,
          onSelect: () => {
            actions.onExpandProject?.(project.id);
            actions.onSelect({ objectType: "project", objectId: project.id });
          },
        },
        gateTreeWrite(
          {
            id: "new-experiment",
            label: "New Experiment…",
            onSelect: () => actions.onCreateExperiment(project.id),
          },
          actions.writeDeniedReason,
        ),
        {
          id: "copy-path",
          label: "Copy Path",
          icon: CopyRegular,
          onSelect: () =>
            // The server reports where a project lives; composing it from ids
            // yields a directory that was never created.
            actions.onCopyText(formatQualifiedPath(project.path, actions.pathContext)),
        },
        {
          id: "refresh",
          label: "Refresh",
          icon: ArrowSyncRegular,
          separatorBefore: true,
          onSelect: actions.onRefresh,
        },
        gateTreeWrite(
          {
            id: "delete",
            label: "Delete…",
            destructive: true,
            separatorBefore: true,
            onSelect: () => actions.onDeleteProject(project.id),
          },
          actions.writeDeniedReason,
        ),
      ],
      // Chevron stays because children is always an array. The placeholder is
      // only for the in-flight expand; a loaded project with no experiments
      // shows nothing under the row.
      emptyChildLabel: projectExpanded || project.experimentsError ? undefined : "Loading…",
      children: project.experiments.map((experiment) => {
        const dataLoaded =
          actions.isExperimentExpanded?.(project.id, experiment.id) ?? experiment.runs.length > 0;
        const runCount = dataLoaded
          ? experiment.runs.length
          : (experiment.runCount ?? experiment.runs.length);
        const hasRunCount = dataLoaded || experiment.runCount != null;
        const experimentRollup = actions.rollups
          ? actions.rollups.experiment(experiment.id)
          : undefined;
        return {
          id: experiment.id,
          selectionKey: itemKey({
            kind: "experiment",
            workspaceKey,
            projectId: project.id,
            experimentId: experiment.id,
          }),
          label: experiment.name,
          preview: { kind: "experiment", projectId: project.id, experimentId: experiment.id },
          hoverTitle: experiment.runsError
            ? `${experiment.name} · runs could not be loaded`
            : hasRunCount
              ? `${experiment.name} · ${countLabel(runCount, "run")}`
              : experiment.name,
          icon: BeakerRegular,
          iconColor: tokens.colorNeutralForeground2,
          right: experiment.runsError ? (
            <ProblemIcon detail="The runs could not be loaded." />
          ) : experimentRollup === "none" || (hasRunCount && runCount === 0) ? (
            <StatusIcon status="none" />
          ) : undefined,
          rollup:
            experiment.runsError || experimentRollup === "none" || (hasRunCount && runCount === 0)
              ? undefined
              : rollupGlyph(experimentRollup, treeStatusGlyph(experiment.status)),
          onPrefetch: () => {
            if (!actions.pathContext.workspace?.isRemote) {
              actions.onExpandProject?.(project.id);
              actions.onExpandExperiment?.(project.id, experiment.id);
            }
            actions.onIntentExperiment?.(project.id, experiment.id);
          },
          onSelect: () => {
            actions.onExpandProject?.(project.id);
            actions.onExpandExperiment?.(project.id, experiment.id);
            actions.onSelect({ objectType: "experiment", objectId: experiment.id });
          },
          actions: [
            {
              id: "open",
              label: "Open",
              icon: OpenRegular,
              onSelect: () => {
                actions.onExpandExperiment?.(project.id, experiment.id);
                actions.onSelect({ objectType: "experiment", objectId: experiment.id });
              },
            },
            gateTreeWrite(
              {
                id: "new-run",
                label: "New Run…",
                onSelect: () => actions.onCreateRun(experiment.id),
              },
              actions.writeDeniedReason,
            ),
            {
              id: "open-workflow",
              label: "Open Workflow",
              icon: FlowRegular,
              onSelect: () => {
                const workflow = snapshot.workflows.find(
                  (item) => item.experimentId === experiment.id,
                );
                if (workflow) {
                  actions.onSelect({
                    objectType: "experiment",
                    objectId: workflow.experimentId,
                    experimentView: "workflow",
                  });
                }
              },
              disabled: !snapshot.workflows.some((item) => item.experimentId === experiment.id),
            },
            {
              id: "copy-path",
              label: "Copy Path",
              icon: CopyRegular,
              onSelect: () =>
                actions.onCopyText(formatQualifiedPath(experiment.path, actions.pathContext)),
            },
            gateTreeWrite(
              {
                id: "delete",
                label: "Delete…",
                destructive: true,
                separatorBefore: true,
                onSelect: () => actions.onDeleteExperiment(experiment),
              },
              actions.writeDeniedReason,
            ),
          ],
          // Tree open + data not loaded yet → "Loading…"; loaded empty → "No runs".
          emptyChildLabel: experiment.runsError
            ? "Could not load runs · Refresh to retry"
            : dataLoaded
              ? EMPTY_COPY.runs.title
              : "Loading…",
          children: runChildren(
            experiment.runs,
            (run, prefix) => {
              const row = buildTreeRowLabel(run.parameters, prefix, runLabel(run));
              return {
                id: run.id,
                selectionKey: itemKey({
                  kind: "run",
                  workspaceKey,
                  projectId: project.id,
                  experimentId: experiment.id,
                  runId: run.id,
                }),
                label: row.label,
                detail: row.jobId || undefined,
                hoverTitle: [runLabel(run), row.jobId].filter(Boolean).join(" "),
                preview: {
                  kind: "run",
                  runId: run.id,
                  projectId: project.id,
                  experimentId: experiment.id,
                  workspaceKey,
                  label: runLabel(run),
                },
                right: <StatusIcon status={run.status} />,
                onPrefetch: () => actions.onIntentRun?.(run),
                onSelect: () => actions.onOpenRunView(run),
                actions: buildRunActions(run, actions),
              };
            },
            `${experiment.id}:kind:`,
          ),
        };
      }),
    };
  });
};

// Shallow project leaves for a NON-active workspace — clicking one activates
// that workspace so its full tree loads on the next poll. Kept id-prefixed by
// workspace key so expansion/keys never collide with the active group, whose
// project ids are the real (unprefixed) ones.
const buildShallowProjectNodes = (
  projects: ProjectSummary[],
  searchQuery: string,
  workspaceKey: string,
  onActivate: () => void,
): TreeNode[] => {
  const lowerQuery = searchQuery.toLowerCase().trim();
  return projects
    .filter((project) => !lowerQuery || project.name.toLowerCase().includes(lowerQuery))
    .map((project) => ({
      id: `${workspaceKey}/${project.id}`,
      label: project.name,
      right: treeStatusGlyph(project.status),
      icon: CubeMultipleRegular,
      iconColor: tokens.colorNeutralForeground4,
      onSelect: onActivate,
      actions: [
        {
          id: "open",
          label: "Open Workspace",
          icon: FolderOpenRegular,
          onSelect: onActivate,
        },
      ],
    }));
};

// VS Code multi-root explorer: one collapsible folder per served workspace.
// Active root expands to Project → Experiment → Run; inactive roots list
// shallow projects that switch active on click. Always used when serve has
// ≥1 workspace (including a single root — same chrome as multi-root).
const buildWorkspaceGroupedNodes = (
  snapshot: WorkspaceSnapshot,
  actions: ProjectTreeActions,
  searchQuery: string,
  onActivateWorkspace: (ws: ServedWorkspaceSummary) => void,
  onRemoveWorkspace?: (ws: ServedWorkspaceSummary) => void,
): TreeNode[] => {
  const canRemoveRoot = snapshot.workspaces.length > 1 && Boolean(onRemoveWorkspace);
  return snapshot.workspaces.map((ws) => {
    // Projects without a workspaceKey (legacy/single-ws payloads) belong to
    // the active workspace — never drop them as "no projects".
    const wsProjects = snapshot.projects.filter(
      (project) => project.workspaceKey === ws.key || (project.workspaceKey == null && ws.active),
    );

    const workspaceActions: TreeNodeAction[] = [
      ...(ws.active
        ? [
            gateTreeWrite(
              {
                id: "new-project",
                label: "New Project…",
                onSelect: () => actions.onCreateProject?.(),
              },
              actions.writeDeniedReason,
            ),
          ]
        : [
            {
              id: "open-workspace",
              label: "Open Workspace",
              onSelect: () => onActivateWorkspace(ws),
            },
          ]),
      {
        id: "copy-path",
        label: "Copy Path",
        onSelect: () =>
          actions.onCopyText(
            ws.isRemote || !ws.path
              ? ws.label
              : formatQualifiedPath("", {
                  root: ws.path,
                  workspace: { label: ws.label, isRemote: ws.isRemote, path: ws.path },
                }),
          ),
      },
      gateTreeWrite(
        {
          id: "add-folder",
          label: "Add Folder to Workspace…",
          separatorBefore: true,
          onSelect: () => actions.onAddWorkspace?.(),
        },
        actions.writeDeniedReason,
      ),
      {
        id: "refresh",
        label: "Refresh Explorer",
        onSelect: actions.onRefresh,
      },
      ...(canRemoveRoot
        ? [
            gateTreeWrite(
              {
                id: "remove-folder",
                label: "Remove folder from workspace…",
                destructive: true,
                separatorBefore: true,
                onSelect: () => onRemoveWorkspace?.(ws),
              },
              actions.writeDeniedReason,
            ),
          ]
        : []),
    ];

    const header: TreeNode = {
      id: `ws:${ws.key}`,
      // Short chrome label (Host · leaf); full serve identity stays in title.
      label: shortWorkspaceLabel(ws.label),
      icon: ws.unreachable ? CloudOffRegular : ws.active ? FolderOpenRegular : FolderRegular,
      iconColor: ws.unreachable
        ? tokens.colorStatusDangerForeground1
        : tokens.colorNeutralForeground2,
      emptyChildLabel: ws.unreachable ? "Unreachable" : "No projects",
      hoverTitle: ws.label,
      actions: workspaceActions,
      onSelect: ws.active ? undefined : () => onActivateWorkspace(ws),
    };

    if (ws.unreachable) {
      return { ...header, children: [] };
    }
    if (ws.active) {
      const scopedActions: ProjectTreeActions = {
        ...actions,
        workspaceKey: ws.key,
        workspaceLabel: ws.label,
        pathContext: {
          root: ws.path ?? actions.pathContext.root,
          workspace: { label: ws.label, isRemote: ws.isRemote, path: ws.path },
        },
      };
      return {
        ...header,
        children: buildProjectNodes(snapshot, scopedActions, searchQuery, wsProjects),
      };
    }
    return {
      ...header,
      children: buildShallowProjectNodes(wsProjects, searchQuery, ws.key, () =>
        onActivateWorkspace(ws),
      ),
    };
  });
};

const SERVE_ANCHOR = "__serve_root__";

/** Tree rooted at the served directory. A project is the project row. An
 * experiment or run drops the levels above it. */
export const buildServedRootNodes = (
  snapshot: WorkspaceSnapshot,
  actions: ProjectTreeActions,
  searchQuery: string,
): TreeNode[] => {
  const scope = snapshot.serveScope;
  if (!scope || scope.kind === "workspace.root" || scope.kind === "workspace.project") {
    return buildProjectNodes(snapshot, actions, searchQuery);
  }
  if (scope.kind === "workspace.run") {
    const run = snapshot.runs.find((item) => item.id === scope.id) ?? snapshot.runs[0];
    if (!run) return [];
    return [
      {
        id: run.id,
        selectionKey: itemKey({
          kind: "run",
          workspaceKey: actions.workspaceKey,
          projectId: run.projectId,
          experimentId: run.experimentId,
          runId: run.id,
        }),
        label: runLabel(run),
        preview: {
          kind: "run",
          runId: run.id,
          projectId: run.projectId,
          experimentId: run.experimentId,
          label: runLabel(run),
        },
        right: <StatusIcon status={run.status} />,
        icon: PlayCircleRegular,
        iconColor: tokens.colorNeutralForeground2,
        onSelect: () => actions.onOpenRunView(run),
        actions: buildRunActions(run, actions),
      },
    ];
  }
  const stamped: WorkspaceSnapshot = {
    ...snapshot,
    projects: [
      {
        id: SERVE_ANCHOR,
        name: scope.name,
        path: "",
        status: "active",
        summary: "",
        updatedAt: "",
      },
    ],
    experiments: snapshot.experiments.map((experiment) => ({
      ...experiment,
      projectId: experiment.projectId || SERVE_ANCHOR,
    })),
  };
  const [wrapped] = buildProjectNodes(stamped, actions, searchQuery);
  return wrapped?.children ?? [];
};

export const buildProjectExpandPath = (
  snapshot: WorkspaceSnapshot,
  activeId: string | undefined,
  searchQuery: string,
): string[] => {
  // Always expand active served workspace roots (VS Code multi-root defaults open).
  const ids: string[] = snapshot.workspaces
    .filter((ws) => ws.active || searchQuery)
    .map((ws) => `ws:${ws.key}`);

  if (searchQuery) {
    for (const project of snapshot.projects) {
      ids.push(project.id);
      for (const experiment of snapshot.experiments.filter((e) => e.projectId === project.id)) {
        ids.push(experiment.id);
      }
    }
    return ids;
  }

  if (!activeId) return ids;

  if (snapshot.projects.some((p) => p.id === activeId)) {
    ids.push(activeId);
  }
  const experiment = snapshot.experiments.find((e) => e.id === activeId);
  if (experiment) {
    ids.push(experiment.projectId, experiment.id);
  }
  const run = snapshot.runs.find((r) => r.id === activeId);
  if (run) {
    ids.push(run.projectId, run.experimentId);
    // The kind header the run sits under (`runChildren`).
    if (kindOf(run)) ids.push(`${run.experimentId}:kind:${kindOf(run)}`);
  }
  return ids;
};

/** Complete Projects explorer: hierarchy, multi-root workspace chrome, and CRUD dialogs. */
export const ProjectsExplorer = ({
  snapshot,
  selection,
  searchQuery,
  onSelect,
  onRefresh,
  projectTree: {
    onExpandProject,
    onExpandExperiment,
    isProjectExpanded,
    isExperimentExpanded,
    dataEpoch,
  },
}: Pick<
  NavigationExplorerProps,
  "snapshot" | "selection" | "searchQuery" | "onSelect" | "onRefresh" | "projectTree"
>): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [addWorkspaceOpen, setAddWorkspaceOpen] = useState(false);
  const [createExperimentProjectId, setCreateExperimentProjectId] = useState<string | null>(null);
  const [createRunExperimentId, setCreateRunExperimentId] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { writeDeniedReason } = usePermissions();
  const queryClient = useQueryClient();
  const compare = useCompareSet();
  const activeId = selection?.objectId;
  const fallbackWorkspace = snapshot.workspaces.find((ws) => ws.active) ?? snapshot.workspaces[0];
  const fallbackWorkspaceKey = fallbackWorkspace?.key ?? "local";
  const fallbackWorkspaceLabel = fallbackWorkspace?.label ?? fallbackWorkspaceKey;

  const pathContext: PathDisplayContext = useMemo(() => {
    const active =
      snapshot.workspaces.find((workspace) => workspace.active) ?? snapshot.workspaces[0] ?? null;
    return {
      root: getWorkspaceFs().root,
      workspace: active
        ? { label: active.label, isRemote: active.isRemote, path: active.path }
        : null,
    };
  }, [snapshot.workspaces]);

  const deleteProject = async (projectId: string): Promise<void> => {
    const name = snapshot.projects.find((project) => project.id === projectId)?.name;
    const confirmed = await confirm({
      title: name ? `Delete project “${name}”?` : "Delete this project?",
      description: "Its experiments, runs and attempts are removed from the workspace.",
      confirmLabel: "Delete project",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await projectsApi.deleteProject(projectId);
      onRefresh();
    } catch (error) {
      console.error("Failed to delete project:", error);
      toast.error("Could not delete the project.", errorDetail(error));
    }
  };

  const deleteExperiment = async (experiment: ExperimentSummary): Promise<void> => {
    const confirmed = await confirm({
      title: `Delete experiment “${experiment.name}”?`,
      description:
        "Its runs and their attempts are removed from the workspace. Registered assets stay.",
      confirmLabel: "Delete experiment",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await experimentsApi.deleteExperiment(experiment.projectId, experiment.id);
      onRefresh();
    } catch (error) {
      console.error("Failed to delete experiment:", error);
      toast.error("Could not delete the experiment.", errorDetail(error));
    }
  };

  // The same inventory the status bar reads (one cache entry): the tree badges
  // count the open set, not every failure ever recorded.
  const inventory = useQuery(workspaceRunsQueryOptions());
  const rollups = useMemo(
    () => (inventory.data ? treeRollupsOf(inventory.data.runs) : undefined),
    [inventory.data],
  );

  const actions: ProjectTreeActions = {
    rollups,
    onSelect,
    onCreateExperiment: setCreateExperimentProjectId,
    onCreateRun: setCreateRunExperimentId,
    onDeleteProject: (projectId) => void deleteProject(projectId),
    onDeleteExperiment: (experiment) => void deleteExperiment(experiment),
    onOpenRunView: (run, objectView) =>
      onSelect({ objectType: "run", objectId: run.id, objectView }),
    onCopyText: (value) => void copyText(value),
    pathContext,
    onRefresh,
    onCreateProject: () => setCreateProjectOpen(true),
    onAddWorkspace: () => setAddWorkspaceOpen(true),
    onExpandProject,
    onExpandExperiment,
    onIntentProject: () => {
      prefetchRenderer("project");
    },
    onIntentExperiment: () => {
      prefetchRenderer("experiment");
    },
    onIntentRun: (run) => {
      prefetchRenderer("run");
      const executionId = defaultExecutionId(run.executionHistory);
      if (!executionId) return;
      void queryClient.prefetchQuery(
        executionOutputsQueryOptions(run.projectId, run.experimentId, run.id, executionId),
      );
    },
    isProjectExpanded,
    isExperimentExpanded,
    writeDeniedReason,
    workspaceKey: fallbackWorkspaceKey,
    workspaceLabel: fallbackWorkspaceLabel,
  };

  const activateWorkspace = (workspace: ServedWorkspaceSummary): void => {
    void workspaceApi
      .activate(workspace)
      .then(() => onRefresh())
      .catch((error) => console.warn(`Failed to switch to workspace ${workspace.key}:`, error));
  };
  const removeWorkspace = async (workspace: ServedWorkspaceSummary): Promise<void> => {
    if (snapshot.workspaces.length <= 1) return;
    const confirmed = await confirm({
      title: "Remove Folder from Workspace?",
      description: (
        <>
          <code className={layoutStyles.code}>{shortWorkspaceLabel(workspace.label)}</code> will
          leave the explorer. Files on disk are not deleted.
        </>
      ),
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await workspacesApi.removeWorkspace(workspace.key);
      onRefresh();
    } catch (error) {
      toast.error("Could not remove the workspace.", errorDetail(error));
    }
  };

  const workspaceScoped = !snapshot.serveScope || snapshot.serveScope.kind === "workspace.root";
  // One served folder lists its projects at the root (frames 211:6742 ff.);
  // a workspace header appears only once a second folder is added.
  const nodes = workspaceScoped
    ? snapshot.workspaces.length > 1
      ? buildWorkspaceGroupedNodes(
          snapshot,
          actions,
          searchQuery,
          activateWorkspace,
          (workspace) => void removeWorkspace(workspace),
        )
      : buildProjectNodes(snapshot, actions, searchQuery)
    : buildServedRootNodes(snapshot, actions, searchQuery);

  const backgroundActions: TreeNodeAction[] = [
    ...(workspaceScoped
      ? [
          gateTreeWrite(
            {
              id: "add-folder",
              label: "Add Folder to Workspace…",
              onSelect: () => setAddWorkspaceOpen(true),
            },
            writeDeniedReason,
          ),
          gateTreeWrite(
            {
              id: "new-project",
              label: "New Project…",
              onSelect: () => setCreateProjectOpen(true),
            },
            writeDeniedReason,
          ),
        ]
      : []),
    {
      id: "refresh",
      label: "Refresh Explorer",
      separatorBefore: true,
      onSelect: onRefresh,
    },
  ];
  const emptyWorkspace =
    snapshot.serveScope?.kind === "workspace.root" &&
    !snapshot.projects.length &&
    !snapshot.workspaces.some((ws) => ws.unreachable);
  const headerActions = (
    <>
      <Tooltip content="Refresh projects" relationship="label">
        <Button
          onClick={onRefresh}
          appearance="subtle"
          size="small"
          aria-label="Refresh projects"
          icon={<ArrowSyncRegular className={layoutStyles.projectsExplorerIcon} />}
        />
      </Tooltip>
      {workspaceScoped ? (
        <CreateProjectDialog
          onProjectCreated={onRefresh}
          writeDeniedReason={writeDeniedReason}
          open={createProjectOpen}
          onOpenChange={setCreateProjectOpen}
          showTrigger={!emptyWorkspace}
        />
      ) : null}
    </>
  );
  const expandPath = useMemo(
    () => buildProjectExpandPath(snapshot, activeId, searchQuery),
    [snapshot, activeId, searchQuery],
  );
  const createRunExperiment = createRunExperimentId
    ? snapshot.experiments.find((experiment) => experiment.id === createRunExperimentId)
    : null;

  return (
    <>
      <LeftExplorer title="Projects" actions={headerActions} blankMenu={backgroundActions}>
        {emptyWorkspace ? (
          <div className={layoutStyles.empty}>
            <EmptyState
              title="No projects"
              density="inline"
              action={
                <Button
                  appearance="primary"
                  icon={<AddRegular />}
                  disabled={Boolean(writeDeniedReason)}
                  onClick={() => setCreateProjectOpen(true)}
                >
                  New project
                </Button>
              }
            />
          </div>
        ) : (
          <TreeView
            nodes={nodes}
            activeId={activeId}
            expandPath={expandPath}
            dataEpoch={dataEpoch}
            selectedIds={compare.keys}
            onModifierSelect={(ids, modifiers) => {
              const items = ids
                .map((key) =>
                  itemFromSelectionKey(snapshot, key, fallbackWorkspaceKey, fallbackWorkspaceLabel),
                )
                .filter((item): item is NonNullable<typeof item> => item !== null);
              if (items.length === 0) return;
              const ctx = {
                isSubtreeLoaded: (ref: Parameters<typeof isSubtreeLoaded>[1]) =>
                  isSubtreeLoaded(snapshot, ref),
                siblingRuns: siblingRunItems.bind(null, snapshot),
              };
              if (modifiers.meta && ids.length === 1) {
                const key = ids[0];
                if (key && compare.has(key)) {
                  compare.remove(key);
                  return;
                }
              }
              try {
                compare.addMany(items, ctx);
              } catch {
                // Subtree not loaded: leave the bag unchanged (mergeIntoBag throws).
              }
            }}
            emptyTitle={searchQuery ? EMPTY_COPY.projectsFilter.title : EMPTY_COPY.entries.title}
            onExpand={(nodeId) => {
              if (snapshot.projects.some((project) => project.id === nodeId)) {
                onExpandProject?.(nodeId);
                return;
              }
              const experiment = snapshot.experiments.find((item) => item.id === nodeId);
              if (experiment) onExpandExperiment?.(experiment.projectId, experiment.id);
            }}
          />
        )}
      </LeftExplorer>

      <AddWorkspaceDialog
        open={addWorkspaceOpen}
        onOpenChange={setAddWorkspaceOpen}
        onAdded={onRefresh}
      />
      {createExperimentProjectId ? (
        <CreateExperimentDialog
          projectId={createExperimentProjectId}
          open
          trigger={null}
          onOpenChange={(open) => {
            if (!open) setCreateExperimentProjectId(null);
          }}
          onExperimentCreated={onRefresh}
        />
      ) : null}
      {createRunExperiment ? (
        <CreateRunDialog
          projectId={createRunExperiment.projectId}
          experimentId={createRunExperiment.id}
          workflowFile={experimentWorkflowLabel(createRunExperiment)}
          open
          trigger={null}
          onOpenChange={(open) => {
            if (!open) setCreateRunExperimentId(null);
          }}
          onRunCreated={(runId) => {
            onRefresh();
            setCreateRunExperimentId(null);
            onSelect({ objectType: "run", objectId: runId });
          }}
        />
      ) : null}
      {confirmDialog}
    </>
  );
};
