import {
  Button,
  Caption1Strong,
  createFocusOutlineStyle,
  Divider,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  type ComponentType,
  Fragment,
  type JSX,
  type ReactNode,
  type SVGProps,
  useEffect,
  useRef,
} from "react";
import { Group, Panel, Separator, useDefaultLayout, usePanelRef } from "react-resizable-panels";
import type { TreeNodeAction } from "@/app/panels/TreeView";

const useStyles = makeStyles({
  current: { boxShadow: `inset 3px 0 ${tokens.colorBrandStroke1}` },
  destination: { display: "grid", justifyItems: "center" },
  rail: {
    width: "44px",
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    paddingBlock: tokens.spacingVerticalXS,
    overflowY: "auto",
    flexShrink: 0,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  footer: { marginTop: "auto", display: "grid", gap: tokens.spacingVerticalXS },
  column: {
    display: "flex",
    height: "100%",
    minHeight: 0,
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground2,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalS,
    padding: tokens.spacingHorizontalS,
  },
  actions: { display: "flex", alignItems: "center" },
  body: { minHeight: 0, flexGrow: 1, overflow: "auto" },
  group: { minHeight: 0, flexGrow: 1 },
  separator: {
    height: tokens.strokeWidthThick,
    position: "relative",
    backgroundColor: tokens.colorNeutralStroke1,
    ":focus-visible": { backgroundColor: tokens.colorBrandStroke1 },
    ...createFocusOutlineStyle(),
  },
});
export interface LeftIconRailItem {
  id: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Add a quiet visual group boundary before this item. */
  separatorBefore?: boolean;
  /** Hover / focus intent: start loading this section before click. */
  onIntent?: () => void;
}

export interface LeftIconRailProps {
  items: LeftIconRailItem[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Optional item pinned to the bottom of the rail. */
  footer?: LeftIconRailItem | null;
  /** Controls above the footer item (the account menu). */
  footerSlot?: ReactNode;
  ariaLabel?: string;
  className?: string;
}

export function LeftIconRail({
  items,
  activeId,
  onSelect,
  footer,
  footerSlot,
  ariaLabel = "Activity bar",
  className,
}: LeftIconRailProps) {
  const styles = useStyles();
  const itemButton = ({ id, label, icon: Icon, onIntent }: LeftIconRailItem) => (
    <div className={mergeClasses(styles.destination, id === activeId && styles.current)}>
      <Tooltip content={label} relationship="label" positioning="after">
        <Button
          appearance="subtle"
          aria-pressed={id === activeId}
          aria-label={label}
          icon={<Icon width={20} height={20} />}
          onClick={() => onSelect(id)}
          onPointerEnter={onIntent}
          onFocus={onIntent}
        />
      </Tooltip>
    </div>
  );
  return (
    <nav
      aria-label={ariaLabel}
      data-shell-region="activitybar"
      className={mergeClasses(styles.rail, className)}
    >
      {items.map((item) => (
        <Fragment key={item.id}>
          {item.separatorBefore && <Divider />}
          {itemButton(item)}
        </Fragment>
      ))}
      <div className={styles.footer}>
        {footerSlot}
        {footer && itemButton(footer)}
      </div>
    </nav>
  );
}
export interface LeftExplorerProps {
  title: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
  /** Context-menu items shown when the explorer's blank area is opened. */
  blankMenu?: TreeNodeAction[];
  className?: string;
  bodyClassName?: string;
}

export function LeftExplorer({
  title,
  actions,
  toolbar,
  children,
  blankMenu,
  className,
  bodyClassName,
}: LeftExplorerProps) {
  const styles = useStyles();
  const column = (
    <div className={mergeClasses(styles.column, className)}>
      <header className={styles.header}>
        <Caption1Strong as="h2">{title}</Caption1Strong>
        {actions && <div className={styles.actions}>{actions}</div>}
        {toolbar}
      </header>
      <div className={mergeClasses(styles.body, bodyClassName)}>{children}</div>
    </div>
  );
  if (!blankMenu?.length) return column;
  return (
    <Menu openOnContext>
      <MenuTrigger disableButtonEnhancement>{column}</MenuTrigger>
      <MenuPopover>
        <MenuList>
          {blankMenu.map((action) => (
            <Fragment key={action.id}>
              {action.separatorBefore && <MenuDivider />}
              <MenuItem disabled={action.disabled} title={action.title} onClick={action.onSelect}>
                {action.label}
              </MenuItem>
            </Fragment>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
export interface ExplorerDockProps {
  /** The explorer column; takes whatever height the dock leaves it. */
  children: ReactNode;
  /** The surface pinned below it, resizable and persisted across sessions. */
  dock: ReactNode;
  /**
   * Panel-group id. Products namespace it so two docks in one app — or two
   * apps in one browser origin — do not share a persisted height.
   */
  id?: string;
  /** Storage key for the persisted split. Defaults to `${id}.size`. */
  autoSaveId?: string;
  /**
   * Fold the dock to its header (`collapsedSize`) without unmounting the
   * explorer above it; the persisted split is left alone while folded.
   */
  collapsed?: boolean;
  collapsedSize?: string;
}

export function ExplorerDock({
  children,
  dock,
  id = "explorer-dock",
  autoSaveId,
  collapsed = false,
  collapsedSize = "32px",
}: ExplorerDockProps): JSX.Element {
  const styles = useStyles();
  const saved = useDefaultLayout({
    id: `${autoSaveId ?? id}.v4`,
    panelIds: ["explorer", "dock"],
    onlySaveAfterUserInteractions: true,
  });
  const panel = usePanelRef();
  const expandedSize = useRef<string>(
    saved.defaultLayout?.dock ? `${saved.defaultLayout.dock}%` : "160px",
  );
  useEffect(() => {
    // Constraints register with the group after the panel commits.
    const frame = requestAnimationFrame(() =>
      panel.current?.resize(collapsed ? collapsedSize : expandedSize.current),
    );
    return () => cancelAnimationFrame(frame);
  }, [collapsed, collapsedSize, panel]);
  return (
    <Group
      id={id}
      orientation="vertical"
      className={styles.group}
      defaultLayout={collapsed ? undefined : saved.defaultLayout}
      onLayoutChanged={(layout, meta) => {
        if (!collapsed && meta.isUserInteraction) {
          expandedSize.current = `${layout.dock}%`;
          saved.onLayoutChanged(layout, meta);
        }
      }}
    >
      <Panel id="explorer" minSize="88px">
        {children}
      </Panel>
      <Separator
        aria-label="Resize pinned items"
        disabled={collapsed}
        className={styles.separator}
      />
      <Panel
        id="dock"
        panelRef={panel}
        defaultSize={collapsed ? collapsedSize : "160px"}
        minSize={collapsed ? collapsedSize : "88px"}
        maxSize={collapsed ? collapsedSize : "70%"}
      >
        {dock}
      </Panel>
    </Group>
  );
}
