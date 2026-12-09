import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Tab,
  TabList,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ChevronDoubleRightRegular } from "@fluentui/react-icons";
import type { ComponentType } from "react";
import {
  Activity,
  type ComponentProps,
  createContext,
  type ReactNode,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { ViewLabel } from "./ViewLabel";

const useLayoutStyles = makeStyles({
  row: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    paddingLeft: tokens.spacingHorizontalS,
    "@media (width < 40rem)": {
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
  bar: { display: "flex", alignItems: "center", flexShrink: 0, minWidth: 0 },
  strip: { overflowX: "auto", minWidth: 0, flex: "1 1 auto" },
  list: { width: "max-content" },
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

/**
 * View tabs (L00): one 32px row aligned to the 24px content gutter, VS Code
 * underline on the active view. When the views do not fit, the row still
 * scrolls and `» n` lists the ones out of sight.
 */
export const EntityTabBar = ({
  tabs,
  trailing,
  className,
  listClassName,
  triggerClassName,
}: EntityTabBarProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const styles = useStyles();
  const strip = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const state = useContext(TabState);
  const active = state?.active;
  const [clipped, setClipped] = useState<readonly string[]>([]);

  const measure = useCallback(() => {
    const element = strip.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const hidden = [...element.querySelectorAll<HTMLElement>('[role="tab"]')]
      .filter((trigger) => {
        const rect = trigger.getBoundingClientRect();
        return rect.right > box.right + 1 || rect.left < box.left - 1;
      })
      .map((trigger) => trigger.dataset.value ?? "");
    setClipped((current) =>
      current.length === hidden.length && current.every((value, i) => value === hidden[i])
        ? current
        : hidden,
    );
  }, []);

  // A strip narrower than its tabs scrolls; keep the selected one in view.
  useEffect(() => {
    if (!active) return;
    const trigger = strip.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    trigger?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    measure();
  }, [active, measure]);

  useEffect(() => {
    const element = strip.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    // The scroller keeps its size while labels grow (counts arrive): watch the list too.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (list.current) observer.observe(list.current);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, [measure]);

  const compact = useIsMobile(640);
  const hiddenTabs = tabs.filter((tab) => clipped.includes(tab.value));

  return (
    <div className={mergeClasses(styles.bar, className)}>
      <div ref={strip} className={styles.strip}>
        <TabList
          ref={list}
          aria-label="Views"
          selectedValue={active}
          onTabSelect={(_, data) => state?.select(String(data.value))}
          className={mergeClasses(styles.list, listClassName)}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const glyphOnly = compact && Icon;
            const name = [tab.label, tab.count, tab.dirty && "Unsaved"].filter(Boolean).join(" ");
            const item = (
              <Tab
                key={tab.value}
                value={tab.value}
                data-value={tab.value}
                disabled={tab.disabled}
                className={triggerClassName}
                aria-label={glyphOnly ? name : undefined}
                icon={glyphOnly ? <Icon /> : undefined}
              >
                {glyphOnly ? undefined : <ViewLabel {...tab} />}
              </Tab>
            );
            return glyphOnly ? (
              <Tooltip key={tab.value} content={name} relationship="label">
                {item}
              </Tooltip>
            ) : (
              item
            );
          })}
        </TabList>
      </div>
      {hiddenTabs.length > 0 && state ? (
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              aria-label={`${hiddenTabs.length} more views`}
              icon={<ChevronDoubleRightRegular />}
            >
              {hiddenTabs.length}
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {hiddenTabs.map((tab) => (
                <MenuItem
                  key={tab.value}
                  disabled={tab.disabled}
                  onClick={() => state.select(tab.value)}
                >
                  {tab.label}
                </MenuItem>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      ) : null}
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
