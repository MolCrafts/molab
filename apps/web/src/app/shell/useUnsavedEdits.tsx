/**
 * One guard for an editor with unsaved edits (L06, L07): ⌘S saves while its
 * tab is the active editor, closing the browser tab asks the browser, and
 * leaving the editor within its own editor tab asks through the L13 dialog.
 * Moving to another tab leaves the editor open behind it, and closing its tab
 * asks in the editor area. It also marks the editor tab ● (`dirtyEditors`).
 */

import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from "@fluentui/react-components";
import { type JSX, useEffect, useLayoutEffect } from "react";
import { type Location, useBlocker } from "react-router-dom";
import { useEditorDocument } from "./activeEditor";
import { useMarkEditorDirty } from "./dirtyEditors";
import { editorTabKeyOf } from "./useEditorTabs";

export interface UnsavedEditsOptions {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  /** What the dialog names: "the AlphaFold Baseline workflow", "README.md". */
  subject: string;
  /** The editor's page in the dirty-tab store (a base path, or a path with `?file=…`). */
  markPath: string | null;
  /**
   * Whether `next` is still this editor (no prompt). Default: same pathname —
   * the views of one page are one editor.
   */
  sameEditor?: (current: Location, next: Location) => boolean;
}

const samePathname = (current: Location, next: Location): boolean =>
  current.pathname === next.pathname;

export const useUnsavedEdits = ({
  dirty,
  saving,
  onSave,
  subject,
  markPath,
  sameEditor = samePathname,
}: UnsavedEditsOptions): JSX.Element => {
  useMarkEditorDirty(markPath, dirty);
  const document = useEditorDocument();
  const active = document?.active ?? true;

  // Switch ownership before the new tab can receive input. Monaco can
  // consume the bubbling keydown, so handle the workbench save in capture.
  useLayoutEffect(() => {
    if (!active || !dirty || saving) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        onSave();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [active, dirty, saving, onSave]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!dirty || sameEditor(currentLocation, nextLocation)) return false;
    // Outside the editor area (a page rendered alone) any departure leaves it.
    if (!document) return true;
    return (
      editorTabKeyOf(currentLocation) === document.key &&
      editorTabKeyOf(nextLocation) === document.key
    );
  });
  useEffect(() => {
    if (blocker.state === "blocked" && !dirty) blocker.reset?.();
  }, [blocker, dirty]);

  return (
    <Dialog
      modalType="alert"
      open={blocker.state === "blocked"}
      onOpenChange={(_, data) => {
        if (!data.open) blocker.reset?.();
      }}
    >
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Leave with unsaved changes?</DialogTitle>
          <DialogContent>
            Your edits to {subject} are not saved. Leaving discards them.
          </DialogContent>
          <DialogActions>
            <Button onClick={() => blocker.reset?.()}>Stay</Button>
            <Button appearance="primary" onClick={() => blocker.proceed?.()}>
              Leave
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
