/**
 * The editor of a workspace file (Figma L07-1 … L07-5): the text in Monaco,
 * with no header row — the editor tab names the file, the breadcrumb gives its
 * path. Its actions sit in the tab row as icons only (owner rule: icon OR text):
 * Save (lit while there are edits), Preview and Preview to the side (when a
 * preview plugin claims the file), ⋯ with Download and Copy path.
 *
 * Edits mark the tab ●, ⌘S saves, leaving asks (L13). A failed save is one red
 * text band and the edits stay — it used to replace the editor with “Could not
 * load file” and lose them. File text is a TanStack query.
 *
 * Preview-host contract: the preview *content* comes from whichever
 * `FilePreviewPlugin` the registry resolves (markdown, TeX, structures, …);
 * this editor only hosts it.
 */
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  shorthands,
  ToggleButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  EyeRegular,
  MoreHorizontalRegular,
  SaveRegular,
  SplitHorizontalRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type JSX, Suspense, useCallback, useMemo, useState } from "react";
import { workspaceApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import { LazySurface } from "@/app/layout/LazySurface";
import { fileEditorMark } from "@/app/shell/dirtyEditors";
import { useUnsavedEdits } from "@/app/shell/useUnsavedEdits";
import {
  fileKeys,
  workspaceFileBytesQueryOptions,
  workspaceFileTextQueryOptions,
} from "@/app/state/entityQueries";
import type { FileKind, RendererProps } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { WorkbenchOperationState } from "@/components/workbench";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import {
  type FilePreviewPlugin,
  filePreviewPayload,
  filePreviewPluginRegistry,
} from "@/lib/file-preview-plugins";
import { ui } from "@/lib/ui-tokens";

import { MonacoEditor } from "./MonacoEditor";

const useLayoutStyles = makeStyles({
  scrollArea: {
    height: "100%",
    minHeight: "0",
    overflow: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
  button: {
    color: tokens.colorBrandForeground1,
  },
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  previewToTheSide: {
    [ui.media.narrow]: {
      display: "none",
    },
  },
  menuPopover: {
    width: ui.column.description,
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  label: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fileEditorRow2: {
    display: "flex",
    minHeight: "0",
    flex: "1",
  },
  content: {
    minWidth: "0",
    flex: "1",
  },
  fileEditorContent: {
    minWidth: "0",
    flex: "1",
    borderLeftStyle: "solid",
    borderLeftWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    [ui.media.narrow]: {
      display: "none",
    },
  },
});

type Layout = "source" | "preview" | "split";

const LANGUAGE: Partial<Record<FileKind, string>> = {
  json: "json",
  yaml: "yaml",
  python: "python",
  markdown: "markdown",
};

/** The last layout chosen for a kind of preview (a per-viewer convenience). */
const layoutKey = (pluginId: string): string => `molab.editor.layout.${pluginId}`;
const readLayout = (pluginId: string): Layout => {
  try {
    const stored = window.localStorage.getItem(layoutKey(pluginId));
    return stored === "preview" || stored === "split" ? stored : "source";
  } catch {
    return "source";
  }
};
const writeLayout = (pluginId: string, layout: Layout): void => {
  try {
    window.localStorage.setItem(layoutKey(pluginId), layout);
  } catch {
    // Storage blocked: the choice simply is not remembered.
  }
};

const nameOf = (path: string): string => path.split("/").pop() ?? path;

const PreviewPane = ({
  plugin,
  text,
  bytes,
  path,
  assetId,
}: {
  plugin: FilePreviewPlugin;
  text: string;
  bytes?: Uint8Array;
  path: string;
  assetId?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.scrollArea}>
      <LazySurface
        resetKey={`file-preview:${plugin.id}:${path}`}
        loadingTitle={`Loading ${plugin.name} preview…`}
      >
        <plugin.Component
          content={text}
          bytes={bytes}
          name={nameOf(path)}
          path={path}
          folderId="workspace"
          assetId={assetId}
        />
      </LazySurface>
    </div>
  );
};

const FileEditor = ({
  path,
  fileKind,
  plugin,
  assetId,
}: {
  path: string;
  fileKind: FileKind;
  plugin: FilePreviewPlugin | null;
  assetId?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const queryClient = useQueryClient();
  const wantsBytes = Boolean(
    plugin && filePreviewPayload(plugin, { name: nameOf(path), path }) === "bytes",
  );
  const query = useQuery({ ...workspaceFileTextQueryOptions(path), enabled: !wantsBytes });
  const bytes = useQuery({ ...workspaceFileBytesQueryOptions(path), enabled: wantsBytes });
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayoutState] = useState<Layout>(() =>
    plugin ? readLayout(plugin.id) : "source",
  );
  const setLayout = (next: Layout): void => {
    setLayoutState(next);
    if (plugin) writeLayout(plugin.id, next);
  };

  const saved = query.data ?? "";
  const text = draft ?? saved;
  const dirty = draft !== null;

  const save = useCallback(async (): Promise<void> => {
    if (draft === null) return;
    setSaving(true);
    setError(null);
    try {
      await workspaceApi.writeFile(path, draft);
      queryClient.setQueryData(fileKeys.text(path), draft);
      setDraft(null);
    } catch (saveError) {
      // The editor and the edits stay; the band says why (L07-4).
      setError(
        `Couldn't save ${nameOf(path)} — ${saveError instanceof Error ? saveError.message : "the server refused it"}. Your edits are kept.`,
      );
    } finally {
      setSaving(false);
    }
  }, [draft, path, queryClient]);

  const leaveDialog = useUnsavedEdits({
    dirty,
    saving,
    onSave: () => void save(),
    subject: nameOf(path),
    markPath: fileEditorMark(path),
    sameEditor: (current, next) =>
      current.pathname === next.pathname &&
      new URLSearchParams(current.search).get("file") ===
        new URLSearchParams(next.search).get("file"),
  });

  const actions = (
    <div className={layoutStyles.row}>
      {dirty ? (
        // Only while there is something to save (L07-1 / L07-3); the tab carries ● too.
        <Tooltip content={saving ? "Saving…" : "Save"} relationship="label">
          <Button
            disabled={saving}
            className={layoutStyles.button}
            onClick={() => void save()}
            appearance="subtle"
            size="small"
            aria-label={saving ? "Saving…" : "Save"}
            icon={<SaveRegular aria-hidden />}
            aria-keyshortcuts="⌘S"
          />
        </Tooltip>
      ) : null}
      {plugin && !wantsBytes ? (
        <>
          <Tooltip content="Preview" relationship="label">
            <ToggleButton
              onClick={() => setLayout(layout === "preview" ? "source" : "preview")}
              appearance="subtle"
              size="small"
              checked={layout === "preview"}
              aria-label="Preview"
              icon={<EyeRegular aria-hidden className={layoutStyles.icon} />}
            />
          </Tooltip>
          <Tooltip content="Preview to the side" relationship="label">
            <ToggleButton
              onClick={() => setLayout(layout === "split" ? "source" : "split")}
              className={layoutStyles.previewToTheSide}
              appearance="subtle"
              size="small"
              checked={layout === "split"}
              aria-label="Preview to the side"
              icon={<SplitHorizontalRegular aria-hidden className={layoutStyles.icon} />}
            />
          </Tooltip>
        </>
      ) : null}
      <Menu>
        <Tooltip content="More actions" relationship="label">
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              size="small"
              aria-label="More actions"
              icon={<MoreHorizontalRegular aria-hidden />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover className={layoutStyles.menuPopover}>
          <MenuList>
            <MenuItem>
              <a href={workspaceApi.downloadUrl(path)} download={nameOf(path)}>
                Download
              </a>
            </MenuItem>
            <MenuItem
              onClick={() => {
                void navigator.clipboard.writeText(path);
                toast("Copied path");
              }}
            >
              Copy path
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </div>
  );

  const reading = wantsBytes ? bytes : query;
  if (reading.isPending) {
    return (
      <WorkbenchOperationState
        kind="loading"
        title="Loading file…"
        skeletonRows={ui.skeleton.long}
      />
    );
  }
  if (reading.isError) {
    return (
      <ErrorBar sentence="Could not load file." detail={apiErrorMessage(reading.error, path)} />
    );
  }

  const source = (
    <Suspense fallback={<WorkbenchOperationState kind="loading" title="Loading editor…" />}>
      <MonacoEditor
        height="100%"
        language={LANGUAGE[fileKind] ?? "plaintext"}
        value={text}
        onChange={(next) => setDraft((next ?? "") === saved ? null : (next ?? ""))}
        options={{ minimap: { enabled: false }, wordWrap: "on", scrollBeyondLastLine: false }}
      />
    </Suspense>
  );

  return (
    <div className={layoutStyles.column}>
      <WorkspaceDocumentActions>{actions}</WorkspaceDocumentActions>
      {error ? (
        <ErrorBar
          sentence="Could not save the file."
          dismiss={() => setError(null)}
          detail={error}
        />
      ) : null}
      <div className={layoutStyles.fileEditorRow2}>
        {plugin && (wantsBytes || layout === "preview") ? (
          <div className={layoutStyles.content}>
            <PreviewPane
              plugin={plugin}
              text={wantsBytes ? "" : text}
              bytes={wantsBytes ? bytes.data : undefined}
              path={path}
              assetId={assetId}
            />
          </div>
        ) : (
          <>
            <div className={layoutStyles.content}>{source}</div>
            {plugin && layout === "split" ? (
              <div className={layoutStyles.fileEditorContent}>
                <PreviewPane plugin={plugin} text={text} path={path} assetId={assetId} />
              </div>
            ) : null}
          </>
        )}
      </div>
      {leaveDialog}
    </div>
  );
};

export const TextEditor = ({ selection }: RendererProps): JSX.Element => {
  const contributionGeneration = useContributionGeneration();
  const plugin = useMemo(() => {
    void contributionGeneration;
    if (selection.objectType !== "workspace-file") return null;
    return filePreviewPluginRegistry.getPluginForFile(
      nameOf(selection.filePath),
      selection.filePath,
      {
        hasPreviewSidecar: selection.hasPreviewSidecar,
      },
    );
  }, [selection, contributionGeneration]);

  if (selection.objectType !== "workspace-file") {
    return <WorkbenchOperationState kind="empty" title="Not a file" />;
  }
  return (
    <FileEditor
      key={selection.objectId}
      path={selection.objectId}
      fileKind={selection.fileKind}
      plugin={plugin}
      assetId={selection.assetId}
    />
  );
};
