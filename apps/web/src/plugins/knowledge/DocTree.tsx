import {
  Button,
  Field,
  Input,
  makeStyles,
  mergeClasses,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Select,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  AddRegular,
  ArrowClockwiseRegular,
  BeakerRegular,
  BookOpenRegular,
  CubeMultipleRegular,
  FilterRegular,
  LockClosedRegular,
  PlayCircleRegular,
  SearchRegular,
} from "@fluentui/react-icons";
import { useQueryClient } from "@tanstack/react-query";
import { type ComponentType, type JSX, useEffect, useState } from "react";
import { knowledgeApi } from "@/api";
import type { KnowledgeSearchRow } from "@/api/generated/models/KnowledgeSearchRow";
import { type TreeNode, type TreeNodeAction, TreeView } from "@/app/panels/TreeView";
import { runLabel } from "@/app/runs/runTitle";
import type { Selection, WorkspaceSnapshot } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { FailureMessage } from "@/components/FailureMessage";
import { usePrompt } from "@/components/PromptDialog";
import { WorkbenchOperationState } from "@/components/workbench";
import { CreateDocDialog, type CreateDocInput } from "./CreateDocDialog";
import { runsForHost } from "./docTemplates";
import { HostPickerDialog } from "./HostPickerDialog";
import { hostLabel } from "./hostLabel";
import { knowledgeClassOf } from "./knowledgeClass";
import { knowledgeClassIcon } from "./knowledgeClassIcon";
import { buildDocTree, type DocTreeNode, KB_GROUP_ID, listHostOptions } from "./knowledgeDocTree";
import { knowledgeNoteQueryOptions } from "./queries";
import { useKnowledgeDocs, useKnowledgeFacets } from "./useKnowledgeDocs";

const useLayoutStyles = makeStyles({
  icon: {
    width: "14px",
    height: "14px",
  },
  detail: {
    height: "6px",
    width: "6px",
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandForeground1,
  },
  popoverSurface: {
    width: "224px",
    padding: "0",
  },
  readonly: {
    width: "0.875rem",
    height: "0.875rem",
    color: tokens.colorNeutralForeground2,
  },
  text: {
    color: tokens.colorNeutralForeground2,
  },
  docTreeDetail: {
    fontWeight: tokens.fontWeightSemibold,
  },
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
  },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalXXS,
  },
  docTreeRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
  },
  docTreeDetail2: {
    width: "6px",
    height: "6px",
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandForeground1,
  },
  docTreePopoverSurface: {
    boxSizing: "border-box",
    "& input": { minWidth: 0 },
    "& > span": { width: "100%" },
    padding: tokens.spacingHorizontalS,
  },
  docTreeIcon: {
    width: "1rem",
    height: "1rem",
  },
  workbenchOperationState: {
    paddingInline: tokens.spacingHorizontalS,
  },
  docTreeContent: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
    paddingInline: "4px",
  },
  docTreeWorkbenchOperationState: {
    position: "absolute",
    width: "1px",
    height: "1px",
    padding: "0",
    margin: "-1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    ...shorthands.borderWidth("0"),
  },
  button: {
    display: "block",
    width: "100%",
    textAlign: "left",
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground3,
    },
  },
  label: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    color: tokens.colorNeutralForeground1,
  },
  caption: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  docTreeCaption: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontStyle: "italic",
    color: tokens.colorNeutralForeground2,
  },
  docTreeCaption2: {
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

interface KnowledgeFilterProps {
  tags: string[];
  statuses: string[];
  tag: string | null;
  status: string | null;
  disabled?: boolean;
  onTagChange: (tag: string | null) => void;
  onStatusChange: (status: string | null) => void;
}

/**
 * Tag/status filter for the knowledge tree — a popover command list of the
 * available facets. Selecting a facet drives `listKnowledge(?tag=&status=)`
 * server-side (06 query support) so the tree narrows to matching notes; the
 * same selection toggles off to clear.
 */
const KnowledgeFilter = ({
  tags,
  statuses,
  tag,
  status,
  disabled = false,
  onTagChange,
  onStatusChange,
}: KnowledgeFilterProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const active = tag !== null || status !== null;
  return (
    <Popover>
      <PopoverTrigger disableButtonEnhancement>
        <Button
          disabled={disabled}
          appearance="subtle"
          size="small"
          aria-label="Filter knowledge"
          title="Filter knowledge"
        >
          <FilterRegular className={layoutStyles.icon} />
          {active && <span className={layoutStyles.detail} />}
        </Button>
      </PopoverTrigger>
      <PopoverSurface className={layoutStyles.popoverSurface}>
        <Field label="Status">
          <Select
            appearance="underline"
            value={status ?? ""}
            onChange={(_, data) => onStatusChange(data.value || null)}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="Tag">
          <Select
            appearance="underline"
            value={tag ?? ""}
            onChange={(_, data) => onTagChange(data.value || null)}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        {active && (
          <Button
            onClick={() => {
              onTagChange(null);
              onStatusChange(null);
            }}
          >
            Clear filters
          </Button>
        )}
      </PopoverSurface>
    </Popover>
  );
};

interface DocTreeProps {
  snapshot: WorkspaceSnapshot;
  /** The currently-selected Note's bundle-relative path (drives active row). */
  activeId?: string;
  onSelect: (selection: Selection) => void;
}

const groupPresentation = (
  snapshot: WorkspaceSnapshot,
  hostPath: string,
): { label: string; icon: ComponentType<{ className?: string }> } => {
  const project = snapshot.projects.find((row) => row.path === hostPath);
  if (project) return { label: project.name, icon: CubeMultipleRegular };
  const experiment = snapshot.experiments.find((row) => row.path === hostPath);
  if (experiment) return { label: experiment.name, icon: BeakerRegular };
  const run = snapshot.runs.find((row) => row.path === hostPath);
  if (run) return { label: runLabel(run), icon: PlayCircleRegular };
  return {
    label: hostPath.split("/").pop() || hostLabel(snapshot, hostPath),
    icon: BookOpenRegular,
  };
};

const ReadOnlyMark = (): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <LockClosedRegular aria-label="read-only" className={layoutStyles.readonly} />;
};

const collectExpandIds = (nodes: DocTreeNode[], acc: string[]): string[] => {
  for (const node of nodes) {
    if (node.children.length > 0) {
      acc.push(node.id);
      collectExpandIds(node.children, acc);
    }
  }
  return acc;
};

export const DocTree = ({ snapshot, activeId, onSelect }: DocTreeProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const queryClient = useQueryClient();
  const [tag, setTag] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const { notes, loading, error, reload, createDoc, renameDoc, moveDoc, deleteDoc } =
    useKnowledgeDocs({ tag, status });
  const {
    tags,
    statuses,
    loading: facetsLoading,
    error: facetsError,
    reload: reloadFacets,
  } = useKnowledgeFacets();
  const filtering = tag !== null || status !== null;
  // Body-aware search (vision-loop-08): a non-empty query switches the tree to
  // a flat hit list served by GET /knowledge/search (Knowledge.search).
  const [searchAnchor, setSearchAnchor] = useState<HTMLDivElement | null>(null);
  const [search, setSearch] = useState("");
  const [searchHits, setSearchHits] = useState<KnowledgeSearchRow[]>([]);
  const [searchTruncated, setSearchTruncated] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchRequestVersion, setSearchRequestVersion] = useState(0);
  useEffect(() => {
    void searchRequestVersion;
    const query = search.trim();
    if (!query) {
      setSearchHits([]);
      setSearchTruncated(false);
      setSearchLoading(false);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    setSearchLoading(true);
    setSearchError(null);
    const handle = window.setTimeout(() => {
      void knowledgeApi
        .searchKnowledge(query)
        .then((response) => {
          if (cancelled) return;
          setSearchHits(response.hits);
          setSearchTruncated(response.truncated);
        })
        .catch((err) => {
          if (!cancelled) {
            setSearchError(
              err instanceof Error ? err.message : "Failed to search knowledge documents",
            );
          }
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [search, searchRequestVersion]);
  const searching = search.trim().length > 0;
  const handleSearchChange = (value: string): void => {
    setSearch(value);
    setSearchError(null);
    if (value.trim()) {
      setSearchLoading(true);
      return;
    }
    setSearchLoading(false);
    setSearchHits([]);
    setSearchTruncated(false);
  };
  const { prompt, dialog: promptDialog } = usePrompt();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [operationLabel, setOperationLabel] = useState<string | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [operationSuccess, setOperationSuccess] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ path: string; hostPath: string } | null>(null);
  const [createHost, setCreateHost] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!operationSuccess) return;
    const handle = window.setTimeout(() => setOperationSuccess(null), 3000);
    return () => window.clearTimeout(handle);
  }, [operationSuccess]);

  const tree = buildDocTree(
    notes.map((n) => ({
      relPath: n.relPath,
      name: n.relPath.split("/").pop() ?? n.name,
      hostPath: n.hostPath ?? "",
    })),
    [
      ...snapshot.projects.filter(
        (project) =>
          !project.workspaceKey ||
          snapshot.workspaces.some(
            (workspace) => workspace.active && workspace.key === project.workspaceKey,
          ),
      ),
      ...snapshot.experiments,
    ],
  );

  const guard = async (
    runningLabel: string,
    successLabel: string,
    run: () => Promise<void>,
  ): Promise<void> => {
    setOperationLabel(runningLabel);
    setOperationError(null);
    setOperationSuccess(null);
    try {
      await run();
      setOperationSuccess(successLabel);
    } catch (err) {
      setOperationError(err instanceof Error ? err.message : String(err));
    } finally {
      setOperationLabel(null);
    }
  };

  const handleCreate = (hostPath: string): void => {
    setCreateError(null);
    setCreateHost(hostPath);
  };

  const [creating, setCreating] = useState(false);
  const submitCreate = async (input: CreateDocInput): Promise<void> => {
    if (createHost === null || creating) return;
    setCreating(true);
    try {
      const relPath = await createDoc(input.name, createHost, input);
      setCreateHost(null);
      onSelect({ objectType: "knowledge", objectId: relPath });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create document.");
    } finally {
      setCreating(false);
    }
  };

  const handleRename = async (path: string, current: string): Promise<void> => {
    const name = await prompt({
      title: "Rename document",
      label: "New name",
      defaultValue: current,
      confirmLabel: "Rename",
    });
    if (!name || name === current) return;
    await guard("Renaming document…", "Document renamed.", () => renameDoc(path, name));
  };

  const handleMove = (path: string, currentHost: string): void => {
    setMoveTarget({ path, hostPath: currentHost });
  };

  const handleDelete = async (path: string, name: string): Promise<void> => {
    const confirmed = await confirm({
      title: `Delete document “${name}”?`,
      description:
        "The file is removed from the workspace. Documents that cite it keep a broken link.",
      confirmLabel: "Delete document",
      destructive: true,
    });
    if (!confirmed) return;
    await guard("Deleting document…", "Document deleted.", () => deleteDoc(path));
  };

  const docActions = (node: DocTreeNode): TreeNodeAction[] => {
    if (node.relPath === null || node.readOnly) return [];
    const path = node.relPath;
    return [
      {
        id: "rename",
        label: "Rename",
        disabled: operationLabel !== null,
        onSelect: () => void handleRename(path, node.name),
      },
      {
        id: "move",
        label: "Move",
        disabled: operationLabel !== null,
        onSelect: () => void handleMove(path, node.hostPath),
      },
      {
        id: "delete",
        label: "Delete…",
        disabled: operationLabel !== null,
        destructive: true,
        separatorBefore: true,
        onSelect: () => void handleDelete(path, node.name),
      },
    ];
  };

  const toTreeNode = (node: DocTreeNode): TreeNode => {
    if (node.kind === "doc" && node.relPath) {
      const path = node.relPath;
      return {
        id: node.id,
        label: node.name,
        icon: knowledgeClassIcon(
          knowledgeClassOf(notes.find((note) => note.relPath === path) ?? { cls: "" }),
        ),
        iconClassName: layoutStyles.text,
        ...(node.readOnly ? { right: <ReadOnlyMark /> } : {}),
        onPrefetch: () => {
          void import("./KnowledgeViewer");
          void queryClient.prefetchQuery(knowledgeNoteQueryOptions(path));
        },
        onSelect: () => onSelect({ objectType: "knowledge", objectId: path }),
        preview: { kind: "knowledge", path },
        actions: docActions(node),
      };
    }
    if (node.readOnly) {
      // The workspace's own Notes above a served project: opened, never written here.
      return {
        id: node.id,
        label: node.name,
        hoverTitle: "The workspace's Notes. Serve the workspace to change them.",
        icon: LockClosedRegular,
        iconClassName: layoutStyles.text,
        labelClassName: layoutStyles.docTreeDetail,
        children: node.children.map(toTreeNode),
      };
    }
    const presented =
      node.id === KB_GROUP_ID
        ? { label: node.name, icon: BookOpenRegular }
        : groupPresentation(snapshot, node.hostPath);
    const project = snapshot.projects.find((project) => project.path === node.hostPath);
    return {
      id: node.id,
      label: presented.label,
      onSelect: project
        ? () =>
            onSelect({
              objectType: "project",
              objectId: project.id,
              pluginView: "relations",
              pluginExplorer: "knowledge",
            })
        : undefined,
      icon: presented.icon,
      iconClassName: layoutStyles.text,
      labelClassName: layoutStyles.docTreeDetail,
      actions: [
        ...(project
          ? [
              {
                id: "plugins",
                label: "Open Knowledge Map",
                onSelect: () =>
                  onSelect({
                    objectType: "project",
                    objectId: project.id,
                    pluginView: "relations",
                    pluginExplorer: "knowledge",
                  }),
              },
            ]
          : []),
        {
          id: "new-doc",
          label: "New document",
          disabled: operationLabel !== null,
          onSelect: () => void handleCreate(node.hostPath),
        },
      ],
      children: node.children.map(toTreeNode),
    };
  };

  const nodes = tree.map(toTreeNode);
  const expandPath = collectExpandIds(tree, []);
  const emptyTitle = filtering
    ? `No documents match ${[tag, status].filter(Boolean).join(" and ")}.`
    : "No documents";
  const treeContent =
    nodes.length === 0 ? (
      <WorkbenchOperationState
        kind="empty"
        density="compact"
        title={emptyTitle}
        action={
          filtering ? (
            <Button
              onClick={() => {
                setTag(null);
                setStatus(null);
              }}
            >
              Clear filter
            </Button>
          ) : (
            <Button onClick={() => handleCreate("")}>New document</Button>
          )
        }
      />
    ) : (
      <TreeView nodes={nodes} activeId={activeId} expandPath={expandPath} />
    );

  return (
    <div
      className={layoutStyles.content}
      aria-busy={loading || searchLoading || operationLabel !== null}
    >
      {/* Same action density as LeftExplorer title actions (gap-hairline, compact icons). */}
      <div ref={setSearchAnchor} className={layoutStyles.row}>
        <div className={layoutStyles.docTreeRow}>
          <Tooltip content="Refresh documents" relationship="label">
            <Button
              icon={<ArrowClockwiseRegular />}
              appearance="subtle"
              aria-label="Refresh documents"
              onClick={() => {
                void reload();
                if (filtering) void reloadFacets();
                setSearchRequestVersion((version) => version + 1);
              }}
            />
          </Tooltip>
          <KnowledgeFilter
            tags={tags}
            statuses={statuses}
            tag={tag}
            status={status}
            disabled={operationLabel !== null}
            onTagChange={setTag}
            onStatusChange={setStatus}
          />
          <Popover
            positioning={{
              target: searchAnchor,
              position: "below",
              align: "start",
              matchTargetSize: "width",
            }}
          >
            <PopoverTrigger disableButtonEnhancement>
              <Button
                disabled={operationLabel !== null}
                appearance="subtle"
                size="small"
                aria-label="Search knowledge"
                title="Search knowledge"
              >
                <SearchRegular className={layoutStyles.icon} />
                {searching ? <span className={layoutStyles.docTreeDetail2} /> : null}
              </Button>
            </PopoverTrigger>
            <PopoverSurface className={layoutStyles.docTreePopoverSurface}>
              <Input
                appearance="underline"
                value={search}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search notes…"
                aria-label="Search knowledge"
                autoFocus
              />
            </PopoverSurface>
          </Popover>
        </div>
        <Tooltip content="New document" relationship="label">
          <Button
            disabled={operationLabel !== null}
            onClick={() => void handleCreate("")}
            appearance="subtle"
            size="small"
            aria-label="New document"
            icon={<AddRegular className={layoutStyles.docTreeIcon} />}
          />
        </Tooltip>
      </div>
      {filtering && facetsLoading && tags.length === 0 && statuses.length === 0 && (
        <WorkbenchOperationState
          kind="loading"
          density="inline"
          title="Loading knowledge filters…"
          className={layoutStyles.workbenchOperationState}
        />
      )}
      {filtering && facetsError && (
        <FailureMessage title="Knowledge filters unavailable">{facetsError}</FailureMessage>
      )}
      {operationLabel && (
        <WorkbenchOperationState kind="running" density="compact" title={operationLabel} />
      )}
      {operationError && (
        <FailureMessage title="Document operation failed" onDismiss={() => setOperationError(null)}>
          {operationError}
        </FailureMessage>
      )}
      {operationSuccess && (
        <WorkbenchOperationState kind="success" density="compact" title={operationSuccess} />
      )}
      {searching ? (
        <div className={layoutStyles.docTreeContent}>
          {searchLoading ? (
            <WorkbenchOperationState
              kind="loading"
              density="compact"
              title="Searching knowledge…"
              skeletonRows={3}
            />
          ) : searchError ? (
            <FailureMessage title="Knowledge search failed">{searchError}</FailureMessage>
          ) : searchHits.length === 0 ? (
            <WorkbenchOperationState
              kind="empty"
              density="compact"
              title={`No document matches “${search}”.`}
              action={<Button onClick={() => handleSearchChange("")}>Clear filter</Button>}
            />
          ) : (
            <>
              <WorkbenchOperationState
                kind="success"
                density="inline"
                title={`${searchHits.length} matching document${searchHits.length === 1 ? "" : "s"}`}
                className={layoutStyles.docTreeWorkbenchOperationState}
              />
              {searchHits.map((hit) => (
                <Button
                  type="button"
                  key={hit.path}
                  onClick={() => onSelect({ objectType: "knowledge", objectId: hit.path })}
                  className={mergeClasses(layoutStyles.button, activeId === hit.path && undefined)}
                  appearance="subtle"
                  size="small"
                >
                  <span className={layoutStyles.label}>{hit.title}</span>
                  <span className={layoutStyles.caption}>{hit.path}</span>
                  {hit.snippet && (
                    <span className={layoutStyles.docTreeCaption}>{hit.snippet}</span>
                  )}
                </Button>
              ))}
            </>
          )}
          {searchTruncated && (
            <p className={layoutStyles.docTreeCaption2}>…truncated — refine the query.</p>
          )}
        </div>
      ) : loading && notes.length === 0 ? (
        <WorkbenchOperationState
          kind="loading"
          density="compact"
          title="Loading knowledge documents…"
          skeletonRows={5}
        />
      ) : error && notes.length === 0 ? (
        <FailureMessage title="Could not load knowledge documents">{error}</FailureMessage>
      ) : (
        <>
          {error && (
            <FailureMessage title="Could not refresh knowledge documents">{error}</FailureMessage>
          )}
          {loading ? (
            <WorkbenchOperationState
              kind="running"
              density="compact"
              title="Refreshing knowledge documents…"
            >
              {treeContent}
            </WorkbenchOperationState>
          ) : (
            treeContent
          )}
        </>
      )}
      {promptDialog}
      {confirmDialog}
      <CreateDocDialog
        open={createHost !== null}
        runs={runsForHost(snapshot.runs, createHost ?? "")}
        error={createError}
        busy={creating}
        onOpenChange={(open) => {
          if (!open) setCreateHost(null);
        }}
        onSubmit={submitCreate}
      />
      <HostPickerDialog
        open={moveTarget !== null}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
        options={listHostOptions(snapshot, moveTarget?.hostPath ?? "")}
        onPick={(hostPath) => {
          if (!moveTarget) return;
          const path = moveTarget.path;
          setMoveTarget(null);
          void guard("Moving document…", "Document moved.", () => moveDoc(path, hostPath));
        }}
      />
    </div>
  );
};
