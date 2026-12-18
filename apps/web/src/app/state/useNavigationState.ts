import { useCallback, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  experimentPath,
  knowledgePath,
  legacyCompareRedirect,
  projectPath,
  runPath,
} from "@/app/entities/paths";
import { getNavigationContribution, leftPanelViewFromPath } from "@/app/navigation/sections";
import type {
  ExperimentView,
  LeftPanelView,
  ObjectView,
  ProjectView,
  RendererSnapshot,
  Selection,
} from "@/app/types";
import { embedded, openWorkbench } from "@/lib/mount";

type NavigationSnapshot = Pick<RendererSnapshot, "experiments" | "runs" | "workflows">;

const buildWorkspaceFileSelection = (searchParams: URLSearchParams): Selection | null => {
  const filePath = searchParams.get("file");
  const fileKind = searchParams.get("fileKind");

  if (!filePath || !fileKind) {
    return null;
  }

  const assetId = searchParams.get("assetId");
  return {
    objectType: "workspace-file",
    objectId: filePath,
    filePath,
    fileKind:
      fileKind === "yaml" ||
      fileKind === "json" ||
      fileKind === "python" ||
      fileKind === "markdown" ||
      fileKind === "text" ||
      fileKind === "image"
        ? fileKind
        : "unknown",
    assetId: assetId ?? undefined,
    hasPreviewSidecar: searchParams.get("hasPreviewSidecar") === "1",
  };
};

export { leftPanelViewFromPath as getLeftPanelViewFromPath } from "@/app/navigation/sections";

const parseObjectView = (raw: string | null): ObjectView | undefined => {
  if (!raw || !/^[a-z0-9][a-z0-9:_-]{0,63}$/i.test(raw)) return undefined;
  return raw;
};

/** `?attempt=e02&line=1184` on a run URL: which attempt the page shows, where Logs opens. */
const parseRunFocus = (searchParams: URLSearchParams): { attemptId?: string; logLine?: number } => {
  const attempt = searchParams.get("attempt");
  const line = Number(searchParams.get("line"));
  return {
    ...(attempt && /^[A-Za-z0-9_-]{1,64}$/.test(attempt) ? { attemptId: attempt } : {}),
    ...(Number.isInteger(line) && line > 0 ? { logLine: line } : {}),
  };
};

const parseExperimentView = (raw: string | undefined): ExperimentView | undefined => {
  if (
    raw === "workflow" ||
    raw === "runs" ||
    raw === "parameters" ||
    raw === "notebook" ||
    raw === "products"
  ) {
    return raw;
  }
  return undefined;
};

const parseProjectView = (raw: string | undefined): ProjectView | undefined => {
  if (raw === "metrics" || raw === "experiments" || raw === "knowledge" || raw === "assets")
    return raw;
  // attention / timeline / settings left the project in L02: their links open the Overview.
  return undefined;
};

export const buildSelectionFromLocation = (
  pathname: string,
  searchParams: URLSearchParams,
): Selection | null => {
  const pluginView = parseObjectView(searchParams.get("plugin"));
  const projectId = searchParams.get("project");
  if (pluginView && projectId && ["/knowledge", "/workspace", "/projects"].includes(pathname)) {
    return {
      objectType: "project",
      objectId: projectId,
      pluginView,
      ...(searchParams.get("focus") ? { pluginFocus: searchParams.get("focus") ?? undefined } : {}),
      pluginExplorer:
        pathname === "/workspace" ? "files" : pathname === "/knowledge" ? "knowledge" : "projects",
    };
  }
  const objectView = parseObjectView(searchParams.get("tab"));
  const runFocus = parseRunFocus(searchParams);

  const loneTaskMatch = pathname.match(/^\/run\/([^/]+)\/tasks\/([^/]+)$/);
  if (loneTaskMatch) {
    return {
      objectType: "task",
      taskId: decodeURIComponent(loneTaskMatch[2]),
      runId: decodeURIComponent(loneTaskMatch[1]),
      objectId: decodeURIComponent(loneTaskMatch[2]),
    };
  }

  const loneRunMatch = pathname.match(/^\/run\/([^/]+)$/);
  if (loneRunMatch) {
    return {
      objectType: "run",
      objectId: decodeURIComponent(loneRunMatch[1]),
      objectView,
      ...runFocus,
    };
  }

  const scopedTaskMatch = pathname.match(/^\/experiments\/([^/]+)\/runs\/([^/]+)\/tasks\/([^/]+)$/);
  if (scopedTaskMatch) {
    return {
      objectType: "task",
      taskId: decodeURIComponent(scopedTaskMatch[3]),
      runId: decodeURIComponent(scopedTaskMatch[2]),
      objectId: decodeURIComponent(scopedTaskMatch[3]),
    };
  }

  const scopedRunMatch = pathname.match(/^\/experiments\/([^/]+)\/runs\/([^/]+)$/);
  if (scopedRunMatch) {
    return {
      objectType: "run",
      objectId: decodeURIComponent(scopedRunMatch[2]),
      objectView,
      ...runFocus,
    };
  }

  const scopedExperimentViewMatch = pathname.match(
    /^\/experiments\/([^/]+)\/(workflow|runs|parameters|notebook|products)$/,
  );
  if (scopedExperimentViewMatch) {
    return {
      objectType: "experiment",
      objectId: decodeURIComponent(scopedExperimentViewMatch[1]),
      experimentView: parseExperimentView(scopedExperimentViewMatch[2]),
    };
  }

  const scopedExperimentMatch = pathname.match(/^\/experiments\/([^/]+)$/);
  if (scopedExperimentMatch) {
    return {
      objectType: "experiment",
      objectId: decodeURIComponent(scopedExperimentMatch[1]),
    };
  }

  const taskMatch = pathname.match(
    /^\/projects\/([^/]+)\/experiments\/([^/]+)\/runs\/([^/]+)\/tasks\/([^/]+)$/,
  );
  if (taskMatch) {
    return {
      objectType: "task",
      taskId: decodeURIComponent(taskMatch[4]),
      runId: decodeURIComponent(taskMatch[3]),
      objectId: decodeURIComponent(taskMatch[4]),
    };
  }

  const projectRunMatch = pathname.match(
    /^\/projects\/([^/]+)\/experiments\/([^/]+)\/runs\/([^/]+)$/,
  );
  if (projectRunMatch) {
    return {
      objectType: "run",
      objectId: decodeURIComponent(projectRunMatch[3]),
      objectView,
      ...runFocus,
    };
  }

  const experimentViewMatch = pathname.match(
    /^\/projects\/([^/]+)\/experiments\/([^/]+)\/(workflow|runs|parameters|notebook|products)$/,
  );
  if (experimentViewMatch) {
    return {
      objectType: "experiment",
      objectId: decodeURIComponent(experimentViewMatch[2]),
      experimentView: parseExperimentView(experimentViewMatch[3]),
    };
  }

  const experimentMatch = pathname.match(/^\/projects\/([^/]+)\/experiments\/([^/]+)$/);
  if (experimentMatch) {
    return {
      objectType: "experiment",
      objectId: decodeURIComponent(experimentMatch[2]),
    };
  }

  const projectViewMatch = pathname.match(
    /^\/projects\/([^/]+)\/(metrics|experiments|knowledge|assets|attention|timeline|settings)$/,
  );
  if (projectViewMatch) {
    return {
      objectType: "project",
      objectId: decodeURIComponent(projectViewMatch[1]),
      projectView: parseProjectView(projectViewMatch[2]),
    };
  }

  const projectMatch = pathname.match(/^\/projects\/([^/]+)$/);
  if (projectMatch) {
    return {
      objectType: "project",
      objectId: decodeURIComponent(projectMatch[1]),
    };
  }

  const assetMatch = pathname.match(/^\/assets\/([^/]+)$/);
  if (assetMatch) {
    return {
      objectType: "asset",
      objectId: decodeURIComponent(assetMatch[1]),
    };
  }

  if (pathname === "/knowledge" || pathname.startsWith("/knowledge/")) {
    // The concept's bundle-relative path (which may contain "/") is the rest
    // after "/knowledge/"; bare "/knowledge" is the browse overview.
    const rest = pathname === "/knowledge" ? "" : pathname.slice("/knowledge/".length);
    const version = Number(searchParams.get("version"));
    return {
      objectType: "knowledge",
      objectId: decodeURIComponent(rest),
      ...(rest && Number.isInteger(version) && version > 0 ? { version } : {}),
    };
  }

  if (pathname.startsWith("/workspace")) {
    return buildWorkspaceFileSelection(searchParams);
  }

  return null;
};

export const getSelectionPath = (
  selection: Selection | null,
  snapshot: NavigationSnapshot,
): string => {
  if (!selection) {
    return "/projects";
  }

  switch (selection.objectType) {
    case "project":
      if (selection.pluginView) {
        const root =
          selection.pluginExplorer === "files"
            ? "/workspace"
            : selection.pluginExplorer === "projects"
              ? "/projects"
              : "/knowledge";
        const params = new URLSearchParams({
          project: selection.objectId,
          plugin: selection.pluginView,
        });
        if (selection.pluginFocus) params.set("focus", selection.pluginFocus);
        return `${root}?${params}`;
      }
      return projectPath(selection.objectId, selection.projectView ?? "overview");
    case "experiment": {
      const experiment = snapshot.experiments.find((item) => item.id === selection.objectId);
      if (!experiment) {
        return "/projects";
      }
      return experimentPath(
        experiment.projectId,
        experiment.id,
        selection.experimentView ?? "overview",
      );
    }
    case "run": {
      const run = snapshot.runs.find((item) => item.id === selection.objectId);
      if (!run) {
        return "/projects";
      }
      const path = runPath(run.projectId, run.experimentId, run.id, selection.objectView, {
        attempt: selection.attemptId,
        line: selection.logLine,
      });
      return path;
    }
    case "task": {
      const run = snapshot.runs.find((item) => item.id === selection.runId);
      if (!run) {
        return "/projects";
      }
      return `${runPath(run.projectId, run.experimentId, run.id)}/tasks/${encodeURIComponent(selection.taskId)}`;
    }
    case "workflow": {
      const workflow = snapshot.workflows.find((item) => item.id === selection.workflowId);
      const experiment = workflow
        ? snapshot.experiments.find((item) => item.id === workflow.experimentId)
        : undefined;
      return experiment
        ? experimentPath(experiment.projectId, experiment.id, "workflow")
        : "/projects";
    }
    case "asset":
      return `/assets/${encodeURIComponent(selection.objectId)}`;
    case "knowledge":
      // objectId is a bundle-relative path (may contain "/"); keep the slashes
      // readable in the URL by encoding each segment, not the whole string.
      return selection.version
        ? `${knowledgePath(selection.objectId)}?version=${selection.version}`
        : knowledgePath(selection.objectId);
    case "workspace-file": {
      const params = new URLSearchParams({
        file: selection.filePath,
        fileKind: selection.fileKind,
      });
      if (selection.assetId) {
        params.set("assetId", selection.assetId);
      }
      if (selection.hasPreviewSidecar) {
        params.set("hasPreviewSidecar", "1");
      }
      return `/workspace?${params.toString()}`;
    }
  }
};

export interface HierarchyRouteContext {
  projectId: string;
  experimentId: string | null;
}

/**
 * Parent coordinates encoded in canonical Project/Experiment/Run URLs.
 * Unlike a Selection, this information is available before the lazy entity
 * catalog has loaded, so direct links can hydrate their parent chain.
 */
export const hierarchyRouteContextFromPath = (pathname: string): HierarchyRouteContext | null => {
  const scopedExperiment = pathname.match(/^\/experiments\/([^/]+)/);
  if (scopedExperiment) {
    return {
      projectId: "",
      experimentId: decodeURIComponent(scopedExperiment[1]),
    };
  }
  if (pathname.startsWith("/run/")) {
    return { projectId: "", experimentId: null };
  }
  const match = pathname.match(/^\/projects\/([^/]+)(?:\/experiments\/([^/]+))?(?:\/|$)/);
  if (!match) return null;
  return {
    projectId: decodeURIComponent(match[1]),
    experimentId: match[2] ? decodeURIComponent(match[2]) : null,
  };
};

export interface NavigationState {
  leftPanelView: LeftPanelView;
  selection: Selection | null;
  setLeftPanelView: (view: LeftPanelView) => void;
  setSelection: (selection: Selection | null) => void;
}

export const useNavigationState = (snapshot: NavigationSnapshot): NavigationState => {
  const location = useLocation();
  const navigate = useNavigate();

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);

  const leftPanelView = useMemo(
    () => leftPanelViewFromPath(location.pathname),
    [location.pathname],
  );

  useEffect(() => {
    const redirect = legacyCompareRedirect(location.pathname, location.search);
    if (redirect) navigate(redirect, { replace: true });
  }, [location.pathname, location.search, navigate]);

  const selection = useMemo(
    () => buildSelectionFromLocation(location.pathname, searchParams),
    [location.pathname, searchParams],
  );

  const setSelection = useCallback(
    (nextSelection: Selection | null): void => {
      const path = getSelectionPath(nextSelection, snapshot);
      if (
        embedded &&
        (nextSelection?.objectType !== "run" || nextSelection.objectId !== selection?.objectId)
      ) {
        openWorkbench(path);
        return;
      }
      navigate(path);
    },
    [navigate, snapshot, selection?.objectId],
  );

  const setLeftPanelView = useCallback(
    (view: LeftPanelView): void => {
      const contribution = getNavigationContribution(view);
      if (selection && contribution.retainSelectionFor.includes(selection.objectType)) {
        navigate(getSelectionPath(selection, snapshot));
        return;
      }

      navigate(contribution.route);
    },
    [navigate, selection, snapshot],
  );

  return {
    leftPanelView,
    selection,
    setLeftPanelView,
    setSelection,
  };
};
