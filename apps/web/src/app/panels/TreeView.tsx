import {
  Link,
  Menu,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Tree,
  TreeItem,
  TreeItemLayout,
  tokens,
  treeItemLevelToken,
} from "@fluentui/react-components";
import {
  type ComponentType,
  type JSX,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { ui } from "@/lib/ui-tokens";

export interface TreeClickModifiers {
  shift: boolean;
  meta: boolean;
}

import { EMPTY_COPY, EmptyState } from "@/app/components/entity";
import { usePreview } from "@/app/preview/PreviewContext";
import type { PreviewTarget } from "@/app/preview/target";
import { ContextMenuItems } from "@/components/menu/MenuItems";
import { ProblemIcon } from "@/components/workbench/StatusBadge";

const useLayoutStyles = makeStyles({
  // Rows are 28 px (frames 211:6742 ff.), tighter than Fluent's 32 px default.
  branch: {
    minHeight: ui.row.small,
    paddingLeft: `min(${ui.ratio.fifth}, calc((var(${treeItemLevelToken}) - 1) * ${tokens.spacingHorizontalS}))`,
  },
  leaf: {
    minHeight: ui.row.small,
    paddingLeft: `min(${ui.ratio.third}, calc((var(${treeItemLevelToken}) - 1) * ${tokens.spacingHorizontalS} + ${tokens.spacingHorizontalXXL}))`,
  },
  main: { display: "flex", alignItems: "center", minWidth: 0, flex: 1 },
  label: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // A row's own id beside its name: muted monospace ("dp25_n4 6852861").
  // Gives way before the name does: the job id ellipsizes first, down to a
  // stub ("68…") that still says an id is there, never to nothing.
  detail: {
    flex: "0 100 auto",
    minWidth: ui.prose.label,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    marginInlineStart: tokens.spacingHorizontalSNudge,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  // A group header's count ("teacher-md 4").
  count: {
    flex: "none",
    marginInlineStart: tokens.spacingHorizontalSNudge,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground3,
  },
  hug: { flex: "0 1 auto" },
  // A folder's name stays whole beside its problem sentence.
  keep: { flex: "none" },
  strong: { fontWeight: tokens.fontWeightSemibold },
  problem: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
    flex: "0 100 auto",
    marginInlineStart: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  problemText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  identifier: {
    flex: "none",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  treeRowContent: {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
  },
});

export interface TreeNodeAction {
  id: string;
  label: string;
  /** Shown at the right of the menu item, e.g. "⌥R". */
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  separatorBefore?: boolean;
  title?: string;
  onSelect: () => void;
}

export interface TreeNode {
  id: string;
  label: string;
  /** Hover tooltip; defaults to `label` (e.g. a long name that the row truncates). */
  hoverTitle?: string;
  labelClassName?: string;
  icon?: ComponentType<{ className?: string; color?: string }>;
  iconClassName?: string;
  iconColor?: string;
  leadingAccessory?: ReactNode;
  right?: ReactNode;
  /** The visible text of `right` ("Goal"): the row's accessible name holds it (WCAG 2.5.3). */
  rightText?: string;
  /**
   * Shown at the right only while the branch is collapsed: the roll-up of its
   * runs (Failed > Interrupted > Running > Queued). An open branch shows its
   * rows' own glyphs instead.
   */
  rollup?: ReactNode;
  /** Muted monospace right after the label: a run's job id. */
  detail?: string;
  /** Muted count right after the label: how many rows a group header holds. */
  count?: number;
  /** A group header's label is semibold ("teacher-md"). */
  strong?: boolean;
  /**
   * The row could not be filled in: a neutral Problem glyph and the sentence
   * after the name, with Retry at the right (States · Files, one folder unreadable).
   */
  problem?: { message: string; onRetry?: () => void };
  meta?: ReactNode;
  children?: TreeNode[];
  emptyChildLabel?: string;
  actions?: TreeNodeAction[];
  /** Open the row's page (double-click, ↵). Without `preview`, a click opens too. */
  onSelect?: () => void;
  /** Single click opens this as the italic preview tab; double click pins it. */
  preview?: PreviewTarget;
  /**
   * Intent (hover / keyboard focus): start async work the click will need
   * so the row does not stall after activation.
   */
  onPrefetch?: () => void;
  /**
   * Workspace-qualified bag key. Nodes without it are not modifier-selectable.
   * Distinct from `id`, which is the expand/active row identity.
   */
  selectionKey?: string;
}

interface TreeViewProps {
  nodes: TreeNode[];
  activeId?: string;
  expandPath?: string[];
  emptyTitle?: string;
  emptyIcon?: ReactNode;
  /** Fired when a node is expanded (not collapsed). Used for lazy WorkspaceFs.listdir. */
  onExpand?: (nodeId: string) => void;
  /**
   * Parent bumps this after wiping lazy entity caches (manual refresh). Open
   * empty rows re-fire onExpand even when childCount was already 0.
   */
  dataEpoch?: number;
  /** Bag keys currently in the comparison set. Highlight only; does not navigate. */
  selectedIds?: ReadonlySet<string>;
  /**
   * Modifier click on bag-eligible rows. `ids` are `selectionKey`s in visible
   * preorder (shift range already applied). TreeView does not import the bag.
   */
  onModifierSelect?: (ids: readonly string[], modifiers: TreeClickModifiers) => void;
}

/** Visible bag keys in display order — collapsed subtrees and keyless nodes omitted. */
export const visiblePreorder = (
  nodes: readonly TreeNode[],
  expanded: ReadonlySet<string>,
): string[] => {
  const out: string[] = [];
  const walk = (list: readonly TreeNode[]): void => {
    for (const node of list) {
      if (node.selectionKey) out.push(node.selectionKey);
      if (node.children !== undefined && expanded.has(node.id)) walk(node.children);
    }
  };
  walk(nodes);
  return out;
};

interface RowProps {
  node: TreeNode;
  activeId?: string;
  expanded: Set<string>;

  /** Lazy-load hook — also re-fired when an open node is empty after a refresh. */
  onExpand?: (nodeId: string) => void;
  dataEpoch?: number;
  selectedIds?: ReadonlySet<string>;
  onRowClick?: (node: TreeNode, event: MouseEvent<HTMLElement>) => void;
}

const TreeRow = ({
  node,
  activeId,
  expanded,
  onExpand,
  dataEpoch = 0,
  selectedIds,
  onRowClick,
}: RowProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const previewApi = usePreview();
  const hasChildren = node.children !== undefined;
  const isExpanded = expanded.has(node.id);
  const isActive = activeId === node.id;
  const isBagSelected = Boolean(node.selectionKey && selectedIds?.has(node.selectionKey));
  const Icon = node.icon;
  const actions = node.actions ?? [];
  const needsChildren = isExpanded && node.children?.length === 0;
  const requestedEpoch = useRef<number | null>(null);
  useEffect(() => {
    if (!needsChildren) {
      requestedEpoch.current = null;
    } else if (onExpand && requestedEpoch.current !== dataEpoch) {
      requestedEpoch.current = dataEpoch;
      onExpand(node.id);
    }
  }, [dataEpoch, needsChildren, node.id, onExpand]);

  const pin = () => {
    if (node.preview) previewApi.open(node.preview);
    else node.onSelect?.();
  };
  const row = (
    <TreeItem
      value={node.id}
      itemType={hasChildren ? "branch" : "leaf"}
      aria-selected={isActive || isBagSelected}
      aria-label={[
        node.label,
        node.count,
        node.detail,
        node.rightText,
        typeof node.meta === "string" || typeof node.meta === "number" ? node.meta : undefined,
      ]
        .filter((part) => part !== undefined && part !== "")
        .join(" ")}
      data-tree-id={node.id}
      onClick={(event) => onRowClick?.(node, event)}
      onDoubleClick={(event) => {
        event.stopPropagation();
        pin();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target === event.currentTarget) {
          event.preventDefault();
          event.stopPropagation();
          pin();
        }
      }}
      onPointerEnter={() => node.onPrefetch?.()}
      onFocus={() => node.onPrefetch?.()}
    >
      <TreeItemLayout
        main={{ className: layoutStyles.main }}
        title={node.hoverTitle ?? node.label}
        iconBefore={
          Icon ? (
            <Icon
              className={node.iconClassName}
              color={node.iconColor ?? tokens.colorNeutralForeground2}
            />
          ) : undefined
        }
        aside={
          node.right ||
          node.meta != null ||
          node.problem?.onRetry ||
          (node.rollup && !isExpanded) ? (
            <>
              {node.problem?.onRetry && (
                <Link
                  as="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    node.problem?.onRetry?.();
                  }}
                >
                  Retry
                </Link>
              )}
              {node.right}
              {!isExpanded && node.rollup}
              {node.meta != null && <span className={layoutStyles.identifier}>{node.meta}</span>}
            </>
          ) : undefined
        }
        className={mergeClasses(
          hasChildren ? layoutStyles.branch : layoutStyles.leaf,
          (isActive || isBagSelected) && layoutStyles.treeRowContent,
        )}
      >
        {node.leadingAccessory}
        <span
          className={mergeClasses(
            layoutStyles.label,
            (node.detail || node.count !== undefined) && layoutStyles.hug,
            node.problem && layoutStyles.keep,
            node.strong && layoutStyles.strong,
            node.labelClassName,
          )}
        >
          {node.label}
        </span>
        {node.count !== undefined && <span className={layoutStyles.count}>{node.count}</span>}
        {node.detail && <span className={layoutStyles.detail}>{node.detail}</span>}
        {node.problem && (
          <span className={layoutStyles.problem} title={node.problem.message}>
            <ProblemIcon detail={node.problem.message} />
            <span className={layoutStyles.problemText}>{node.problem.message}</span>
          </span>
        )}
      </TreeItemLayout>
      {hasChildren && (
        <Tree>
          {isExpanded &&
            (node.children?.length ? (
              node.children.map((child) => (
                <TreeRow
                  key={child.id}
                  node={child}
                  activeId={activeId}
                  expanded={expanded}
                  onExpand={onExpand}
                  dataEpoch={dataEpoch}
                  selectedIds={selectedIds}
                  onRowClick={onRowClick}
                />
              ))
            ) : node.emptyChildLabel ? (
              <TreeItem itemType="leaf" value={`${node.id}:empty`}>
                <TreeItemLayout
                  className={layoutStyles.leaf}
                  main={{ className: layoutStyles.main }}
                >
                  <span className={layoutStyles.label}>{node.emptyChildLabel}</span>
                </TreeItemLayout>
              </TreeItem>
            ) : null)}
        </Tree>
      )}
    </TreeItem>
  );
  return actions.length ? (
    <Menu openOnContext>
      <MenuTrigger disableButtonEnhancement>{row}</MenuTrigger>
      <MenuPopover>
        <MenuList>
          <ContextMenuItems actions={actions} />
        </MenuList>
      </MenuPopover>
    </Menu>
  ) : (
    row
  );
};

export const TreeView = ({
  nodes,
  activeId,
  expandPath,
  emptyTitle,
  emptyIcon,
  onExpand,
  dataEpoch = 0,
  selectedIds,
  onModifierSelect,
}: TreeViewProps): JSX.Element => {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(expandPath ?? []));
  const previewApi = usePreview();
  const onExpandRef = useRef(onExpand);
  onExpandRef.current = onExpand;
  const shiftAnchor = useRef<number | null>(null);
  // Stable key so expandPath array identity churn does not re-fire loads.
  const expandPathKey = expandPath?.join("\0") ?? "";

  useEffect(() => {
    if (!expandPathKey) return;
    const ids = expandPathKey.split("\0").filter(Boolean);
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
    // Selection-driven expand must also load children (toggle path already does).
    for (const id of ids) {
      onExpandRef.current?.(id);
    }
  }, [expandPathKey]);

  const handleRowClick = (node: TreeNode, event: MouseEvent<HTMLElement>): void => {
    const modifiers: TreeClickModifiers = {
      shift: event.shiftKey,
      meta: event.metaKey || event.ctrlKey,
    };
    if (onModifierSelect && node.selectionKey && (modifiers.shift || modifiers.meta)) {
      event.preventDefault();
      const ordered = visiblePreorder(nodes, expanded);
      const index = ordered.indexOf(node.selectionKey);
      if (index < 0) return;
      if (modifiers.shift && shiftAnchor.current !== null) {
        const [lo, hi] =
          shiftAnchor.current <= index
            ? [shiftAnchor.current, index]
            : [index, shiftAnchor.current];
        onModifierSelect(ordered.slice(lo, hi + 1), modifiers);
        return;
      }
      shiftAnchor.current = index;
      onModifierSelect([node.selectionKey], modifiers);
      return;
    }
    if (node.selectionKey) {
      const ordered = visiblePreorder(nodes, expanded);
      shiftAnchor.current = ordered.indexOf(node.selectionKey);
    }
    if (node.preview) previewApi.reveal(node.preview);
    else node.onSelect?.();
  };

  if (nodes.length === 0) {
    return (
      <EmptyState
        title={emptyTitle ?? EMPTY_COPY.entries.title}
        icon={emptyIcon}
        density="compact"
      />
    );
  }

  return (
    <Tree
      aria-label="Explorer"
      openItems={expanded}
      onOpenChange={(_, data) => {
        if (data.type === "Click" && !data.open) return;
        setExpanded(new Set([...data.openItems].map(String)));
        if (data.open) onExpandRef.current?.(String(data.value));
      }}
    >
      {nodes.map((node) => (
        <TreeRow
          key={node.id}
          node={node}
          activeId={activeId}
          expanded={expanded}
          onExpand={onExpand}
          dataEpoch={dataEpoch}
          selectedIds={selectedIds}
          onRowClick={handleRowClick}
        />
      ))}
    </Tree>
  );
};
