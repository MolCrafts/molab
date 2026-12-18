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
  Toolbar,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ChevronDownRegular, DismissRegular } from "@fluentui/react-icons";
import { StatusIcon } from "@/components/workbench/StatusBadge";

const useStyles = makeStyles({
  // Each open editor reads as a tab: a box on a recessed strip, divided from
  // its neighbours; the active one takes the page's background and opens
  // into the page below (frames 207:3057 ff.). Fluent tokens only.
  row: {
    display: "flex",
    alignItems: "stretch",
    backgroundColor: tokens.colorNeutralBackground3,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    gap: tokens.spacingHorizontalXS,
  },
  tabs: { minWidth: 0, overflowX: "auto", alignItems: "stretch", marginBottom: "-1px" },
  tab: {
    backgroundColor: tokens.colorNeutralBackground3,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: 0,
    ":first-child": { borderLeft: `1px solid ${tokens.colorNeutralStroke2}` },
    ":hover": { backgroundColor: tokens.colorNeutralBackground3Hover },
  },
  selected: {
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottomColor: tokens.colorNeutralBackground1,
    ":hover": { backgroundColor: tokens.colorNeutralBackground1 },
  },
  caption: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    whiteSpace: "nowrap",
  },
  preview: { fontStyle: "italic" },
  detail: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  actions: {
    marginInlineStart: "auto",
    display: "flex",
    gap: tokens.spacingHorizontalXS,
    alignItems: "center",
  },
});

import { type JSX, type Ref, useEffect, useRef } from "react";

import { isEditorDirty, useDirtyEditors } from "@/app/shell/dirtyEditors";
import type { WorkspaceSnapshot } from "@/app/types";

import { describeEditorTab, type EditorTabPresentation } from "./describeEditorTab";
import type { EditorTab, EditorTabsState } from "./editorTabs";
import { SHORTCUTS } from "./keys";
import { useTabSnapshot } from "./useTabSnapshot";

interface EditorTabStripProps {
  state: EditorTabsState;
  snapshot: WorkspaceSnapshot;
  onActivate: (key: string) => void;
  onClose: (key: string) => void;
  /** Double-click pins an italic preview tab. */
  onPin: (key: string) => void;
  /** Receives the editor-actions slot element. */
  actionsRef: Ref<HTMLDivElement>;
}

const tabTitle = (presentation: EditorTabPresentation): string => {
  const name = presentation.detail
    ? `${presentation.label} ${presentation.detail}`
    : presentation.label;
  return presentation.context ? `${name} — ${presentation.context}` : name;
};

export const EditorTabStrip = ({
  state,
  snapshot,
  onActivate,
  onClose,
  onPin,
  actionsRef,
}: EditorTabStripProps): JSX.Element => {
  const styles = useStyles();
  const strip = useRef<HTMLDivElement>(null);
  // The row scrolls; keep the active tab in view.
  useEffect(() => {
    if (!state.activeKey) return;
    strip.current
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [state.activeKey]);

  const dirtyEditors = useDirtyEditors();
  const tabSnapshot = useTabSnapshot(snapshot);
  const described = state.tabs.map((tab): [EditorTab, EditorTabPresentation] => [
    tab,
    describeEditorTab(tab, tabSnapshot),
  ]);

  const active = described.find(([tab]) => tab.key === state.activeKey);
  const closeLabel = active
    ? `Close ${active[1].label}${isEditorDirty(dirtyEditors, active[0].path) ? " (unsaved)" : ""}`
    : "";
  return (
    <div className={styles.row}>
      <TabList
        ref={strip}
        className={styles.tabs}
        aria-label="Open editors"
        size="small"
        selectedValue={state.activeKey}
        onTabSelect={(_, data) => onActivate(String(data.value))}
      >
        {described.map(([tab, presentation]) => (
          <Tab
            key={tab.key}
            value={tab.key}
            className={mergeClasses(styles.tab, tab.key === state.activeKey && styles.selected)}
            icon={presentation.status ? undefined : <presentation.icon />}
            title={tab.preview ? `${tabTitle(presentation)} (preview)` : tabTitle(presentation)}
            onDoubleClick={() => onPin(tab.key)}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault();
                onClose(tab.key);
              }
            }}
          >
            <span className={styles.caption}>
              {presentation.status && <StatusIcon status={presentation.status} />}
              <span className={tab.preview ? styles.preview : undefined}>
                {presentation.label}
                {isEditorDirty(dirtyEditors, tab.path) && " (unsaved)"}
              </span>
              {presentation.detail && <span className={styles.detail}>{presentation.detail}</span>}
            </span>
          </Tab>
        ))}
      </TabList>
      {active && (
        <Tooltip content={`${closeLabel} (${SHORTCUTS.closeEditor()})`} relationship="label">
          <Button
            size="small"
            appearance="subtle"
            icon={<DismissRegular />}
            onClick={() => onClose(active[0].key)}
          />
        </Tooltip>
      )}
      {described.length > 1 && (
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="Open editors" relationship="label">
              <Button
                size="small"
                appearance="subtle"
                aria-label="Open editors"
                icon={<ChevronDownRegular />}
              />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {described.map(([tab, presentation]) => (
                <MenuItem
                  key={tab.key}
                  icon={presentation.status ? undefined : <presentation.icon />}
                  onClick={() => onActivate(tab.key)}
                >
                  <span className={styles.caption}>
                    {presentation.status && <StatusIcon status={presentation.status} />}
                    {tabTitle(presentation)}
                  </span>
                </MenuItem>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      )}
      <Toolbar
        aria-label="Document commands"
        size="small"
        ref={actionsRef}
        className={styles.actions}
        data-slot="editor-actions"
      />
    </div>
  );
};
