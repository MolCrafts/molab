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
import type { InspectorTarget, WorkspaceSnapshot } from "@/app/types";
import { EditorDocumentProvider } from "./activeEditor";
import type { EditorTab } from "./editorTabs";
import { useEditorTrail } from "./useEditorTrail";

const useStyles = makeStyles({
  document: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 },
  page: { flexGrow: 1, minHeight: 0, overflow: "hidden" },
});

interface EditorPageProps {
  snapshot: WorkspaceSnapshot;
  /** The served workspace's short name, the breadcrumb's first item. */
  workspaceLabel: string;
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
  workspaceLabel,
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
      {trail.length > 0 && (
        <Breadcrumb
          items={[{ kind: "section", label: workspaceLabel, to: "/projects" }, ...trail]}
        />
      )}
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
