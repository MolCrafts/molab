/**
 * The editor area (L00): the open editor tabs as documents of the shared
 * workspace, which the user splits into panes side by side or stacked, by
 * dragging a tab or with Ctrl+Shift+Arrow. The URL shows the active tab; each
 * tab renders its own page (`EditorDocument`). Closing a tab with unsaved
 * edits asks first. The arrangement is kept per served workspace.
 */

import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
} from "@fluentui/react-components";
import { Workspace, type WorkspaceDocument, type WorkspaceLayout } from "@molcrafts/ui/workspace";
import { type JSX, useCallback, useMemo } from "react";
import type { InspectorTarget, WorkspaceSnapshot } from "@/app/types";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { describeEditorTab, type EditorTabPresentation } from "./describeEditorTab";
import { isEditorDirty, useDirtyEditors } from "./dirtyEditors";
import { EditorDocument } from "./EditorDocument";
import type { EditorTabsControls } from "./useEditorTabs";
import { useTabSnapshot } from "./useTabSnapshot";
import { Watermark } from "./Watermark";

const useStyles = makeStyles({
  area: { position: "relative", flexGrow: 1, minHeight: 0 },
  empty: { position: "absolute", inset: 0 },
});

const LAYOUT_PREFIX = "molab.editorLayout.v1";

/** Storage is untrusted: a layout the workspace did not write is not restored. */
const readLayout = (scope: string): WorkspaceLayout | undefined => {
  if (!scope) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(window.localStorage.getItem(`${LAYOUT_PREFIX}:${scope}`) ?? "null");
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const { grid, panels } = parsed as Record<string, unknown>;
  const valid = typeof grid === "object" && grid !== null && typeof panels === "object";
  return valid ? (parsed as WorkspaceLayout) : undefined;
};

const writeLayout = (scope: string, layout: WorkspaceLayout): void => {
  if (!scope) return;
  try {
    window.localStorage.setItem(`${LAYOUT_PREFIX}:${scope}`, JSON.stringify(layout));
  } catch {
    // The arrangement lives in memory for this session only.
  }
};

const tabTitle = (presentation: EditorTabPresentation): string =>
  presentation.context ? `${presentation.label} — ${presentation.context}` : presentation.label;

interface EditorAreaProps {
  editorTabs: EditorTabsControls;
  snapshot: WorkspaceSnapshot;
  workspaceLabel: string;
  inspectorTarget: InspectorTarget;
  onInspectorTargetChange: (target: InspectorTarget) => void;
  onRefresh: () => void;
}

export const EditorArea = ({
  editorTabs,
  snapshot,
  workspaceLabel,
  inspectorTarget,
  onInspectorTargetChange,
  onRefresh,
}: EditorAreaProps): JSX.Element => {
  const styles = useStyles();
  const { state, scope, pendingDiscard } = editorTabs;
  const tabSnapshot = useTabSnapshot(snapshot);
  const dirtyEditors = useDirtyEditors();

  const documents = useMemo(
    (): WorkspaceDocument[] =>
      state.tabs.map((tab) => {
        const presentation = describeEditorTab(tab, tabSnapshot);
        return {
          id: tab.key,
          title: presentation.label,
          description: tabTitle(presentation),
          icon: presentation.status ? (
            <StatusIcon status={presentation.status} />
          ) : (
            <presentation.icon />
          ),
          dirty: isEditorDirty(dirtyEditors, tab.path),
          preview: tab.preview,
          replaces: tab.replaces,
        };
      }),
    [dirtyEditors, state.tabs, tabSnapshot],
  );

  const renderDocument = useCallback(
    (id: string) => {
      const tab = state.tabs.find((candidate) => candidate.key === id);
      return tab ? (
        <EditorDocument
          tab={tab}
          active={tab.key === state.activeKey}
          snapshot={snapshot}
          workspaceLabel={workspaceLabel}
          inspectorTarget={inspectorTarget}
          onInspectorTargetChange={onInspectorTargetChange}
          onRefresh={onRefresh}
        />
      ) : null;
    },
    [state, snapshot, workspaceLabel, inspectorTarget, onInspectorTargetChange, onRefresh],
  );

  const initialLayout = useMemo(() => readLayout(scope), [scope]);
  const onLayoutChange = useCallback(
    (layout: WorkspaceLayout) => writeLayout(scope, layout),
    [scope],
  );
  const { activate } = editorTabs;
  const onActiveChange = useCallback((id: string | undefined) => id && activate(id), [activate]);

  return (
    <div className={styles.area}>
      <Workspace
        // One arrangement per served workspace: another workspace mounts its own.
        key={scope}
        aria-label="Open editors"
        documents={documents}
        renderDocument={renderDocument}
        activeId={state.activeKey ?? undefined}
        onActiveChange={onActiveChange}
        onCloseRequest={editorTabs.close}
        onPinRequest={editorTabs.pin}
        initialLayout={initialLayout}
        onLayoutChange={onLayoutChange}
      />
      {state.tabs.length === 0 && (
        <div className={styles.empty}>
          <Watermark />
        </div>
      )}
      <Dialog
        modalType="alert"
        open={pendingDiscard !== null}
        onOpenChange={(_, data) => {
          if (!data.open) editorTabs.keep();
        }}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Close with unsaved changes?</DialogTitle>
            <DialogContent>
              Your edits to{" "}
              {pendingDiscard ? describeEditorTab(pendingDiscard, tabSnapshot).label : ""} are not
              saved. Closing the tab discards them.
            </DialogContent>
            <DialogActions>
              <Button onClick={editorTabs.keep}>Keep</Button>
              <Button appearance="primary" onClick={editorTabs.discard}>
                Discard
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
};
