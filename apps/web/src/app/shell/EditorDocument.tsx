/**
 * One editor tab's page (L00): it renders at the tab's own location, not the
 * URL's, so every open tab stays mounted — side by side in panes, or behind
 * the tab in front — and keeps its scroll, drafts and view. Navigating inside
 * it moves the URL there, which brings its tab to the front.
 */

import { makeStyles } from "@fluentui/react-components";
import { type JSX, useMemo } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { Breadcrumb } from "@/app/entities/Breadcrumb";
import { leftPanelViewFromPath } from "@/app/navigation/sections";
import { CenterPanel } from "@/app/panels/CenterPanel";
import { buildSelectionFromLocation } from "@/app/state/useNavigationState";
import type { InspectorTarget, LeftPanelView, Selection, WorkspaceSnapshot } from "@/app/types";
import { EditorDocumentProvider } from "./activeEditor";
import type { EditorTab } from "./editorTabs";
import { useEditorTrail } from "./useEditorTrail";

const useStyles = makeStyles({
  document: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 },
  page: { flexGrow: 1, minHeight: 0, overflow: "hidden" },
});

/** Entities whose page has a title row (EntityPage). */
const TITLED: ReadonlySet<Selection["objectType"]> = new Set([
  "project",
  "experiment",
  "run",
  "asset",
  "knowledge",
]);
/** Section pages (nothing open) with a title row; the others keep the breadcrumb. */
const TITLED_SECTIONS: ReadonlySet<LeftPanelView> = new Set(["dashboard", "runs", "asset"]);
const hasTitleRow = (selection: Selection | null, section: LeftPanelView): boolean =>
  selection === null
    ? TITLED_SECTIONS.has(section)
    : TITLED.has(selection.objectType) &&
      !(selection.objectType === "knowledge" && !selection.objectId);

interface EditorPageProps {
  snapshot: WorkspaceSnapshot;
  inspectorTarget: InspectorTarget;
  onInspectorTargetChange: (target: InspectorTarget) => void;
  onRefresh: () => void;
}

interface EditorDocumentProps extends EditorPageProps {
  tab: EditorTab;
  active: boolean;
}

const EditorPage = ({
  snapshot,
  inspectorTarget,
  onInspectorTargetChange,
  onRefresh,
}: EditorPageProps): JSX.Element => {
  const styles = useStyles();
  const { pathname, search } = useLocation();
  const selection = useMemo(
    () => buildSelectionFromLocation(pathname, new URLSearchParams(search)),
    [pathname, search],
  );
  const leftPanelView = leftPanelViewFromPath(pathname);
  const trail = useEditorTrail(selection, leftPanelView, snapshot);
  return (
    <div className={styles.document}>
      {/* An entity page draws its ancestors in its own title row. */}
      {trail.length > 0 && !hasTitleRow(selection, leftPanelView) && <Breadcrumb items={trail} />}
      <div className={styles.page}>
        <CenterPanel
          selection={selection}
          snapshot={snapshot}
          leftPanelView={leftPanelView}
          inspectorTarget={inspectorTarget}
          onInspectorTargetChange={onInspectorTargetChange}
          onRefresh={onRefresh}
        />
      </div>
    </div>
  );
};

export const EditorDocument = ({ tab, active, ...page }: EditorDocumentProps): JSX.Element => {
  const state = useMemo(() => ({ key: tab.key, active }), [tab.key, active]);
  return (
    <EditorDocumentProvider value={state}>
      <Routes location={tab.path}>
        <Route path="*" element={<EditorPage {...page} />} />
      </Routes>
    </EditorDocumentProvider>
  );
};
