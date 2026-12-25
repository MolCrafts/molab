import {
  Body1Strong,
  Button,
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
import { type ComponentType, Fragment, type ReactNode, type SVGProps } from "react";
import type { TreeNodeAction } from "@/app/panels/TreeView";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  current: { boxShadow: `inset ${ui.marker.accent} 0 ${tokens.colorBrandStroke1}` },
  destination: { display: "grid", justifyItems: "center" },
  // A section kept on the rail but not open yet (Dashboard during the redesign): 38 % ink.
  unavailable: { opacity: ui.opacity.disabled },
  rail: {
    width: ui.row.touch,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    paddingBlock: tokens.spacingVerticalXS,
    overflowY: "auto",
    flexShrink: 0,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  spacer: { flexGrow: 1 },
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
});
export interface LeftIconRailItem {
  id: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Add a quiet visual group boundary before this item. */
  separatorBefore?: boolean;
  /** Hover / focus intent: start loading this section before click. */
  onIntent?: () => void;
  /** Shown but not selectable; the tooltip says why. */
  disabledReason?: string;
}

export interface LeftIconRailProps {
  items: LeftIconRailItem[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Optional item pinned to the bottom of the rail. */
  footer?: LeftIconRailItem | null;
  /** Controls above the footer item (the account menu). */
  footerSlot?: ReactNode;
  /** Controls below the footer item, at the very foot of the rail (Help). */
  tailSlot?: ReactNode;
  ariaLabel?: string;
  className?: string;
}

export function LeftIconRail({
  items,
  activeId,
  onSelect,
  footer,
  footerSlot,
  tailSlot,
  ariaLabel = "Activity bar",
  className,
}: LeftIconRailProps) {
  const styles = useStyles();
  const itemButton = ({ id, label, icon: Icon, onIntent, disabledReason }: LeftIconRailItem) => (
    <div
      className={mergeClasses(
        styles.destination,
        id === activeId && !disabledReason && styles.current,
        disabledReason && styles.unavailable,
      )}
    >
      <Tooltip
        content={disabledReason ? `${label}: ${disabledReason}` : label}
        relationship="label"
        positioning="after"
      >
        <Button
          appearance="subtle"
          aria-pressed={id === activeId && !disabledReason}
          aria-label={label}
          disabledFocusable={Boolean(disabledReason)}
          icon={<Icon width={ui.icon.large} height={ui.icon.large} />}
          onClick={() => onSelect(id)}
          onPointerEnter={disabledReason ? undefined : onIntent}
          onFocus={disabledReason ? undefined : onIntent}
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
          {/* The secondary group sits at the foot, with no rule above it (frames). */}
          {item.separatorBefore && <div aria-hidden className={styles.spacer} />}
          {itemButton(item)}
        </Fragment>
      ))}
      <div className={styles.footer}>
        {footerSlot}
        {footer && itemButton(footer)}
        {tailSlot}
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
    <div className={mergeClasses(styles.column, className)} data-testid="explorer">
      <header className={styles.header}>
        <Body1Strong as="h2">{title}</Body1Strong>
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
