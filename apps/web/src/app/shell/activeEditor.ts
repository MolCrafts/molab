/**
 * The editor tab a view renders in (L00). Every open tab stays mounted in the
 * editor area, so a view that listens on the window — ⌘S, a shortcut, Esc —
 * acts only while its tab is the active editor.
 */

import { createContext, useContext } from "react";

export interface EditorDocumentState {
  /** The tab's key (`run:<id>`, `section:runs`, …). */
  key: string;
  /** Whether it is the active editor: the one the URL shows. */
  active: boolean;
}

const EditorDocumentContext = createContext<EditorDocumentState | null>(null);

export const EditorDocumentProvider = EditorDocumentContext.Provider;

/** The tab this view renders in; null outside the editor area (a page rendered alone). */
export const useEditorDocument = (): EditorDocumentState | null =>
  useContext(EditorDocumentContext);

/** Whether this view's window-level keys apply: it is the active editor, or outside the area. */
export const useIsActiveEditor = (): boolean => useContext(EditorDocumentContext)?.active ?? true;
