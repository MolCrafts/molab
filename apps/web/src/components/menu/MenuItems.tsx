/**
 * Menu items (L13; retrofit R5 — icon OR text): every item is a verb and its
 * key at the right, words only, as VS Code menus. Separators group by what they
 * act on; a destructive item is red and carries "…" when it asks first. One
 * renderer for tree, table and explorer context menus.
 */
import {
  MenuDivider,
  MenuItem,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { Fragment, type JSX } from "react";
import { ShortcutHint } from "@/app/shell/ShortcutHint";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  menuItem: {
    gap: tokens.spacingHorizontalS,
  },
  contextMenuItemsMenuItem: {
    color: tokens.colorStatusDangerForeground1,
    "&:focus": {
      color: tokens.colorStatusDangerForeground1,
    },
    "&[data-highlighted]": {
      color: tokens.colorStatusDangerForeground1,
    },
  },
  label: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  overlay: {
    position: "absolute",
    width: ui.marker.hairline,
    height: ui.marker.hairline,
    padding: "0",
    margin: ui.offset.visuallyHidden,
    overflow: "hidden",
    clipPath: `inset(${ui.ratio.half})`,
    whiteSpace: "nowrap",
    ...shorthands.borderWidth("0"),
  },
});

export interface MenuAction {
  id: string;
  label: string;
  /** Shown at the right, e.g. "⌥R". */
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  separatorBefore?: boolean;
  /** Why it is disabled, for hover and assistive tech. */
  title?: string;
  onSelect: () => void;
}

export const ContextMenuItems = ({ actions }: { actions: readonly MenuAction[] }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  return (
    <>
      {actions.map((action) => {
        return (
          <Fragment key={action.id}>
            {action.separatorBefore ? <MenuDivider /> : null}
            <MenuItem
              disabled={action.disabled}
              title={action.title}
              className={mergeClasses(
                layoutStyles.menuItem,
                action.destructive && layoutStyles.contextMenuItemsMenuItem,
              )}
              onClick={() => {
                if (!action.disabled) action.onSelect();
              }}
            >
              <span className={layoutStyles.label}>{action.label}</span>
              {action.shortcut ? <ShortcutHint shortcut={action.shortcut} /> : null}
              {action.disabled && action.title ? (
                <span className={layoutStyles.overlay}>{action.title}</span>
              ) : null}
            </MenuItem>
          </Fragment>
        );
      })}
    </>
  );
};
