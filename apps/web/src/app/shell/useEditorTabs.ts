/**
 * React side of the editor tabs: the open set follows navigation, persists per
 * served workspace, and closing / cycling navigate to the tab's last location.
 * Closing a tab with unsaved edits asks first (L06); editing in the italic
 * preview tab keeps it, so a single click elsewhere never replaces unsaved work.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  leftPanelViewFromPath,
  listAllNavigationContributions,
  navigationVisibleAtScope,
} from "@/app/navigation/sections";
import { buildSelectionFromLocation } from "@/app/state/useNavigationState";
import type { LeftPanelView, Selection, WorkspaceSnapshot } from "@/app/types";
import { describeEditorTab } from "./describeEditorTab";
import { isEditorDirty, useDirtyEditors } from "./dirtyEditors";
import {
  addEditorTabInBackground,
  adjacentEditorTab,
  closeEditorTab,
  type EditorTab,
  type EditorTabsState,
  editorOpenMode,
  editorTabKey,
  followLocation,
  parseStoredEditorTabs,
  pinEditorTab,
  withoutHiddenSections,
} from "./editorTabs";
import { useTabSnapshot } from "./useTabSnapshot";

const STORAGE_PREFIX = "molab.editorTabs.v1";

const storageKey = (workspaceKey: string): string => `${STORAGE_PREFIX}:${workspaceKey}`;

const readTabs = (key: string): EditorTabsState => {
  try {
    return parseStoredEditorTabs(window.localStorage.getItem(key));
  } catch {
    return parseStoredEditorTabs(null);
  }
};

const writeTabs = (key: string, state: EditorTabsState): void => {
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // The open set lives in memory for this session only.
  }
};

/** The tab a location belongs to: the entity (or section page) it shows; null for none. */
export const editorTabKeyOf = ({ pathname, search }: { pathname: string; search: string }) => {
  const view = leftPanelViewFromPath(pathname);
  const landing = listAllNavigationContributions().find(({ id }) => id === view)?.landing;
  return editorTabKey(buildSelectionFromLocation(pathname, new URLSearchParams(search)), {
    id: view,
    hasLanding: Boolean(landing),
  });
};

/** Where the editor goes when the last tab closes: a section with no page of its own. */
const emptyEditorRoute = (view: LeftPanelView): string => {
  const sections = listAllNavigationContributions();
  const current = sections.find((section) => section.id === view);
  if (current && !current.landing) return current.route;
  return sections.find((section) => section.id === "projects")?.route ?? "/projects";
};

export interface EditorTabsControls {
  state: EditorTabsState;
  /** The tab in front: the one just activated, else the URL's (`state.activeKey`). */
  frontKey: string | null;
  /** The served workspace whose open set this is (its stable key; empty until one is known). */
  scope: string;
  /** The tab whose unsaved edits a close would discard, waiting for `discard` or `keep`. */
  pendingDiscard: EditorTab | null;
  discard: () => void;
  keep: () => void;
  /** Add a tab for `path` without leaving the current one. */
  openInBackground: (path: string) => void;
  activate: (key: string) => void;
  /** Close a tab; one with unsaved edits waits in `pendingDiscard`. */
  close: (key: string) => void;
  closeActive: () => void;
  /** Double-click an italic tab: it becomes concrete and stays put. */
  pin: (key: string) => void;
  cycle: (delta: number) => void;
}

export const useEditorTabs = (
  selection: Selection | null,
  leftPanelView: LeftPanelView,
  workspaceSnapshot: WorkspaceSnapshot,
): EditorTabsControls => {
  const snapshot = useTabSnapshot(workspaceSnapshot);
  const location = useLocation();
  const navigate = useNavigate();
  // One open set per served workspace, keyed by its stable key (not the
  // session's query-scope counter, which restarts on every load).
  const workspace =
    snapshot.workspaces.find((candidate) => candidate.active) ?? snapshot.workspaces[0];
  const key = storageKey(workspace?.key ?? "");
  const [loadedKey, setLoadedKey] = useState(key);
  const [state, setState] = useState<EditorTabsState>(() => readTabs(key));
  /** The active tab asked to close; it goes once the URL has left it. */
  const pendingClose = useRef<string | null>(null);

  // A section above the served directory (a project serve's Dashboard) is
  // sent back to the served root: it gets no tab, and a stored one goes.
  const scopeKind = workspaceSnapshot.serveScope?.kind ?? null;
  const prune = useCallback(
    (tabs: EditorTabsState): EditorTabsState =>
      withoutHiddenSections(tabs, (id) => navigationVisibleAtScope(id as LeftPanelView, scopeKind)),
    [scopeKind],
  );
  const section = listAllNavigationContributions().find(({ id }) => id === leftPanelView);
  const tabKey = editorTabKey(selection, {
    id: leftPanelView,
    hasLanding: Boolean(section?.landing) && navigationVisibleAtScope(leftPanelView, scopeKind),
  });
  const path = `${location.pathname}${location.search}`;
  const openMode = editorOpenMode(location.state);
  const kind: EditorTab["kind"] = selection ? selection.objectType : "section";
  const label = tabKey
    ? describeEditorTab({ key: tabKey, path, kind, label: selection?.objectId ?? "" }, snapshot)
        .label
    : "";

  const current = useMemo(
    () => (tabKey ? { key: tabKey, path, kind, label } : null),
    [tabKey, path, kind, label],
  );
  if (loadedKey !== key) {
    setLoadedKey(key);
    setState(prune(followLocation(readTabs(key), current, null, openMode)));
    pendingClose.current = null;
  }

  useEffect(() => {
    const pending = pendingClose.current !== tabKey ? pendingClose.current : null;
    if (pending) pendingClose.current = null;
    setState((previous) => prune(followLocation(previous, current, pending, openMode)));
  }, [current, tabKey, openMode, prune]);

  // Nothing is stored until a workspace is known: a set saved under no key
  // would be handed to whichever workspace loads next.
  const persistable = Boolean(workspace);
  useEffect(() => {
    if (persistable && loadedKey === key) writeTabs(key, state);
  }, [key, loadedKey, persistable, state]);

  // The URL follows an activated tab in a transition, which a refresh can hold
  // up. Until any navigation lands, the tab stays in front.
  const [activated, setActivated] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new location ends the wait
  useEffect(() => setActivated(null), [location]);
  const frontKey = state.tabs.some((tab) => tab.key === activated) ? activated : state.activeKey;

  const activate = useCallback(
    (target: string) => {
      const tab = state.tabs.find((candidate) => candidate.key === target);
      if (!tab) return;
      setActivated(target);
      navigate(tab.path);
    },
    [navigate, state.tabs],
  );

  const closeNow = useCallback(
    (target: string) => {
      const result = closeEditorTab(state, target);
      if (result.state === state) return;
      if (state.activeKey !== target) {
        setState(result.state);
        return;
      }
      pendingClose.current = target;
      navigate(result.next ? result.next.path : emptyEditorRoute(leftPanelView));
    },
    [leftPanelView, navigate, state],
  );

  const dirtyEditors = useDirtyEditors();
  const [pendingDiscard, setPendingDiscard] = useState<string | null>(null);
  const close = useCallback(
    (target: string) => {
      const tab = state.tabs.find((candidate) => candidate.key === target);
      if (tab && isEditorDirty(dirtyEditors, tab.path)) setPendingDiscard(target);
      else closeNow(target);
    },
    [closeNow, dirtyEditors, state.tabs],
  );
  const discard = useCallback(() => {
    if (pendingDiscard) closeNow(pendingDiscard);
    setPendingDiscard(null);
  }, [closeNow, pendingDiscard]);
  const keep = useCallback(() => setPendingDiscard(null), []);

  // Unsaved edits keep the preview tab they were made in (VS Code).
  const dirtyPreview = state.tabs.find(
    (tab) => tab.preview && isEditorDirty(dirtyEditors, tab.path),
  )?.key;
  useEffect(() => {
    if (dirtyPreview) setState((previous) => pinEditorTab(previous, dirtyPreview));
  }, [dirtyPreview]);

  const pin = useCallback((target: string) => {
    setState((previous) => pinEditorTab(previous, target));
  }, []);

  const closeActive = useCallback(() => {
    if (state.activeKey) close(state.activeKey);
  }, [close, state.activeKey]);

  const cycle = useCallback(
    (delta: number) => {
      const next = adjacentEditorTab(state, delta);
      if (next) navigate(next.path);
    },
    [navigate, state],
  );

  const openInBackground = useCallback(
    (target: string) => {
      const url = new URL(target, window.location.origin);
      const openedKey = editorTabKeyOf(url);
      if (!openedKey) return;
      const opened = buildSelectionFromLocation(url.pathname, url.searchParams);
      const openedKind: EditorTab["kind"] = opened ? opened.objectType : "section";
      const tab = {
        key: openedKey,
        path: `${url.pathname}${url.search}`,
        kind: openedKind,
        label: "",
      };
      const presented = describeEditorTab(tab, snapshot).label;
      setState((previous) => addEditorTabInBackground(previous, { ...tab, label: presented }));
    },
    [snapshot],
  );

  return {
    state,
    frontKey,
    scope: workspace?.key ?? "",
    pendingDiscard: state.tabs.find((tab) => tab.key === pendingDiscard) ?? null,
    discard,
    keep,
    openInBackground,
    activate,
    close,
    closeActive,
    pin,
    cycle,
  };
};
