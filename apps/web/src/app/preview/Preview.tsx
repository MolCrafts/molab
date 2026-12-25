import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * The Preview overlay (L12): anchored to the editor's content area, 400 wide
 * (360 at 768–1023), never reflowing the page under it. One component renders
 * every kind; a plugin that registered a right-slot inspector appears as a
 * section under Level 3. Esc closes it once no menu or dialog is open.
 */

import { type JSX, useEffect } from "react";
import { LazySurface } from "@/app/layout/LazySurface";
import { resolveRenderersForSelection } from "@/app/registry";
import type { InspectorTarget, Selection, WorkspaceSnapshot } from "@/app/types";
import { ContainerPreview } from "./ContainerPreview";
import { ContentPreview } from "./ContentPreview";
import { usePreview } from "./PreviewContext";
import { RunPreview } from "./RunPreview";
import { TaskPreview } from "./TaskPreview";
import { type PreviewTarget, previewKey } from "./target";

const useLayoutStyles = makeStyles({
  content: {
    flex: "none",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalM,
    },
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalM,
  },
  h3: {
    paddingBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
  },
  previewBodyContent: {
    minHeight: "0",
    flex: "1",
  },
  preview: {
    position: "absolute",
    top: tokens.spacingVerticalS,
    right: tokens.spacingHorizontalS,
    bottom: tokens.spacingVerticalS,
    zIndex: ui.layer.overlay,
    overflow: "hidden",
    borderRadius: tokens.borderRadiusLarge,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
  },
  previewOverlayPreview: {
    width: ui.measure.sidebar,
  },
  previewOverlayPreview2: {
    width: ui.measure.form,
  },
});

/** The selection a plugin's right-slot renderer understands. */
export const selectionOfTarget = (target: PreviewTarget): Selection => {
  switch (target.kind) {
    case "run":
    case "attempt":
      return { objectType: "run", objectId: target.runId };
    case "task":
      return {
        objectType: "task",
        objectId: target.taskId,
        taskId: target.taskId,
        runId: target.runId,
      };
    case "node":
      return { objectType: "task", objectId: target.taskId, taskId: target.taskId, runId: "" };
    case "experiment":
      return { objectType: "experiment", objectId: target.experimentId };
    case "project":
      return { objectType: "project", objectId: target.projectId };
    case "asset":
      return { objectType: "asset", objectId: target.assetId };
    case "file":
      return {
        objectType: "workspace-file",
        objectId: target.filePath,
        filePath: target.filePath,
        fileKind: target.fileKind,
      };
    case "knowledge":
      return { objectType: "knowledge", objectId: target.path };
  }
};

const NO_INSPECTOR: InspectorTarget = { kind: "object", objectType: "run", objectId: "" };

const PluginSections = ({
  target,
  snapshot,
  onRefresh,
}: {
  target: PreviewTarget;
  snapshot: WorkspaceSnapshot;
  onRefresh: () => void;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const selection = selectionOfTarget(target);
  const renderers = resolveRenderersForSelection(selection, snapshot, "right");
  if (renderers.length === 0) return null;
  return (
    <div className={layoutStyles.content}>
      {renderers.map((renderer) => (
        <section key={renderer.id} aria-label={renderer.title}>
          <h3 className={layoutStyles.h3}>{renderer.title}</h3>
          <LazySurface
            resetKey={`preview:${renderer.id}:${selection.objectId}`}
            loadingTitle={`Loading ${renderer.title}…`}
            errorTitle={`Could not load ${renderer.title}.`}
          >
            <renderer.Component
              selection={selection}
              snapshot={snapshot}
              inspectorTarget={NO_INSPECTOR}
              onInspectorTargetChange={() => {}}
              onRefresh={onRefresh}
            />
          </LazySurface>
        </section>
      ))}
    </div>
  );
};

const overlayOpen = (): boolean =>
  document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]') !== null;

export const PreviewBody = ({
  target,
  snapshot,
  onRefresh,
}: {
  target: PreviewTarget;
  snapshot: WorkspaceSnapshot;
  onRefresh: () => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const controls = usePreview();
  const common = {
    snapshot,
    onPreview: controls.preview,
    onOpen: (next: PreviewTarget, path?: string) => controls.open(next, { path }),
    onOpenInBackground: () => controls.open(target, { background: true }),
    onClose: controls.close,
  };
  return (
    <div className={layoutStyles.column}>
      <div className={layoutStyles.previewBodyContent}>
        {target.kind === "run" || target.kind === "attempt" ? (
          <RunPreview key={previewKey(target)} target={target} onRefresh={onRefresh} {...common} />
        ) : target.kind === "task" || target.kind === "node" ? (
          <TaskPreview key={previewKey(target)} target={target} {...common} />
        ) : target.kind === "experiment" || target.kind === "project" ? (
          <ContainerPreview key={previewKey(target)} target={target} {...common} />
        ) : (
          <ContentPreview key={previewKey(target)} target={target} {...common} />
        )}
      </div>
      <PluginSections target={target} snapshot={snapshot} onRefresh={onRefresh} />
    </div>
  );
};

interface PreviewOverlayProps {
  snapshot: WorkspaceSnapshot;
  narrow: boolean;
  /** False unless the active tab is an italic preview and the target is an item inside it. */
  open: boolean;
  onRefresh: () => void;
}

/** Desktop overlay; phones render `PreviewBody` in a bottom sheet instead. */
export const PreviewOverlay = ({
  snapshot,
  narrow,
  open,
  onRefresh,
}: PreviewOverlayProps): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const { target, close } = usePreview();

  useEffect(() => {
    if (!open || !target) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented || overlayOpen()) return;
      close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, target, close]);

  if (!open || !target) return null;
  return (
    <aside
      aria-label="Preview"
      data-shell-region="preview"
      className={mergeClasses(
        layoutStyles.preview,
        narrow ? layoutStyles.previewOverlayPreview : layoutStyles.previewOverlayPreview2,
      )}
    >
      <PreviewBody target={target} snapshot={snapshot} onRefresh={onRefresh} />
    </aside>
  );
};
