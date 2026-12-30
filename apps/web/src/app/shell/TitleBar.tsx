import {
  Menu,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Toolbar,
  ToolbarButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  DarkThemeRegular,
  PanelBottomContractRegular,
  PanelLeftRegular,
} from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import { setUiTheme, themeChoices, useThemeChoice } from "@/lib/ui-theme";
import { ui } from "@/lib/ui-tokens";
import { SHORTCUTS } from "./keys";
import { ProductMark } from "./ProductMark";

const useStyles = makeStyles({
  header: {
    display: "grid",
    gridTemplateColumns: `1fr minmax(0, ${ui.measure.field}) 1fr`,
    [ui.media.narrow]: { gridTemplateColumns: "auto minmax(0, 1fr) auto" },
    height: ui.row.large,
    flexShrink: 0,
    boxSizing: "border-box",
    borderBottom: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingInline: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  tools: { justifySelf: "end" },
});
interface TitleBarProps {
  search: ReactNode;
  navigationLabel: string;
  sideBarVisible: boolean;
  onToggleSideBar: () => void;
  /** Omitted when no plugin contributes a bottom panel. */
  panelVisible?: boolean;
  onTogglePanel?: () => void;
}

export const TitleBar = ({
  search,
  navigationLabel,
  sideBarVisible,
  onToggleSideBar,
  panelVisible,
  onTogglePanel,
}: TitleBarProps): JSX.Element => {
  const styles = useStyles();
  const theme = useThemeChoice();
  return (
    <header className={styles.header} data-shell-region="titlebar">
      <ProductMark />
      {search}
      <Toolbar size="small" aria-label="Workbench layout" className={styles.tools}>
        <Menu>
          <Tooltip content="Theme" relationship="label">
            <MenuTrigger disableButtonEnhancement>
              <ToolbarButton icon={<DarkThemeRegular />} />
            </MenuTrigger>
          </Tooltip>
          <MenuPopover>
            <MenuList checkedValues={{ theme: [theme] }}>
              {(["system", "light", "dark"] as const).map((value) => (
                <MenuItemRadio
                  key={value}
                  name="theme"
                  value={value}
                  onClick={() => setUiTheme(value)}
                >
                  {themeChoices[value]}
                </MenuItemRadio>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
        <Tooltip content={`${navigationLabel} (${SHORTCUTS.sideBar()})`} relationship="label">
          <ToolbarButton
            aria-pressed={sideBarVisible}
            icon={<PanelLeftRegular />}
            onClick={onToggleSideBar}
          />
        </Tooltip>
        {onTogglePanel && (
          <Tooltip content={`Toggle panel (${SHORTCUTS.panel()})`} relationship="label">
            <ToolbarButton
              aria-pressed={Boolean(panelVisible)}
              icon={<PanelBottomContractRegular />}
              onClick={onTogglePanel}
            />
          </Tooltip>
        )}
      </Toolbar>
    </header>
  );
};
