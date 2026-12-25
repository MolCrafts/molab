import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Overflow,
  OverflowItem,
  Tab,
  TabList,
  Tooltip,
  tokens,
  useIsOverflowItemVisible,
  useOverflowMenu,
} from "@fluentui/react-components";
import { MoreHorizontalRegular } from "@fluentui/react-icons";
import type { ComponentType } from "react";
import {
  Activity,
  type ComponentProps,
  createContext,
  type ReactNode,
  startTransition,
  useContext,
  useState,
} from "react";
import { ui } from "@/lib/ui-tokens";
import { ViewLabel } from "./ViewLabel";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    paddingLeft: tokens.spacingHorizontalS,
    [ui.media.compact]: {
      display: "none",
    },
  },
});

const useStyles = makeStyles({
  root: {
    display: "flex",
    flex: "1 1 auto",
    minHeight: 0,
    flexDirection: "column",
    overflow: "hidden",
  },
  bar: {
    paddingInline: tokens.spacingHorizontalM,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
    minWidth: 0,
  },

  list: { minWidth: 0, flex: "1", overflow: "hidden" },
  panel: {
    display: "flex",
    minHeight: 0,
    flex: "1 1 auto",
    flexDirection: "column",
    overflow: "hidden",
  },
});

export interface EntityTabItem {
  value: string;
  label: string;
  icon?: ComponentType;
  count?: number;
  dirty?: boolean;
  disabled?: boolean;
  /** A rule before this tab: the entity's own views end, contributed views begin. */
  dividerBefore?: boolean;
  menuOnly?: boolean;
}

const TabState = createContext<{
  active: string | undefined;
  visited: ReadonlySet<string>;
  select: (next: string) => void;
} | null>(null);

export const EntityTabs = ({
  className,
  value,
  defaultValue,
  onValueChange,
  ...props
}: Omit<ComponentProps<"div">, "defaultValue"> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const [localValue, setLocalValue] = useState(defaultValue);
  const active = value ?? localValue;
  const [visited, setVisited] = useState<ReadonlySet<string>>(
    () => new Set(active ? [active] : []),
  );
  const select = (next: string): void => {
    startTransition(() => {
      setVisited((previous) => new Set([...previous, ...(active ? [active] : []), next]));
      setLocalValue(next);
      onValueChange?.(next);
    });
  };
  return (
    <TabState.Provider value={{ active, visited, select }}>
      <div className={mergeClasses(styles.root, className)} {...props} />
    </TabState.Provider>
  );
};

interface EntityTabBarProps {
  tabs: EntityTabItem[];
  /** Right end of the row (the run's attempt, L14); hidden on phones. */
  trailing?: ReactNode;
  className?: string;
  listClassName?: string;
  triggerClassName?: string;
}

function MoreItem({ tab }: { tab: EntityTabItem }) {
  const visible = useIsOverflowItemVisible(tab.value);
  const state = useContext(TabState);
  return !tab.menuOnly && visible ? null : (
    <MenuItem disabled={tab.disabled} onClick={() => state?.select(tab.value)}>
      {tab.label}
    </MenuItem>
  );
}

function MoreViews({ tabs }: { tabs: EntityTabItem[] }) {
  const { ref, isOverflowing } = useOverflowMenu<HTMLButtonElement>();
  if (!isOverflowing && !tabs.some((tab) => tab.menuOnly)) return null;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Tooltip content="More views" relationship="label">
          <Button
            ref={ref}
            style={{ marginInlineStart: "auto" }}
            appearance="subtle"
            icon={<MoreHorizontalRegular />}
          />
        </Tooltip>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {tabs.map((tab) => (
            <MoreItem key={tab.value} tab={tab} />
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

export const EntityTabBar = ({
  tabs,
  trailing,
  className,
  listClassName,
  triggerClassName,
}: EntityTabBarProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const styles = useStyles();
  const state = useContext(TabState);
  return (
    <div className={mergeClasses(styles.bar, className)}>
      <Overflow>
        <TabList
          aria-label="Views"
          selectedValue={state?.active}
          onTabSelect={(_, data) => state?.select(String(data.value))}
          className={mergeClasses(styles.list, listClassName)}
        >
          {tabs
            .filter((tab) => !tab.menuOnly)
            .map((tab) => (
              <OverflowItem
                key={tab.value}
                id={tab.value}
                priority={state?.active === tab.value ? 1 : 0}
              >
                <Tab
                  value={tab.value}
                  data-value={tab.value}
                  disabled={tab.disabled}
                  className={triggerClassName}
                >
                  <ViewLabel {...tab} />
                </Tab>
              </OverflowItem>
            ))}
          <MoreViews tabs={tabs} />
        </TabList>
      </Overflow>
      {trailing ? <div className={layoutStyles.row}>{trailing}</div> : null}
    </div>
  );
};

export const EntityTabContent = ({
  className,
  children,
  value,
  ...props
}: ComponentProps<"div"> & { value: string }): JSX.Element | null => {
  const state = useContext(TabState);
  const styles = useStyles();
  const active = !state || state.active === value;
  if (state && !active && !state.visited.has(value)) return null;
  return (
    <div
      role="tabpanel"
      aria-label={value}
      hidden={!active}
      className={active ? mergeClasses(styles.panel, className) : undefined}
      {...props}
    >
      <Activity mode={active ? "visible" : "hidden"}>{children}</Activity>
    </div>
  );
};
