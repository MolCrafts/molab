import {
  Button,
  makeStyles,
  shorthands,
  Tab,
  TabList,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
import { type JSX, useEffect, useState } from "react";
import { ui } from "@/lib/ui-tokens";

import {
  getBottomPanelOpenRequest,
  listBottomPanels,
  subscribeBottomPanelHost,
  useWorkbenchGeneration,
} from "@/plugins/contributions/workbench";

const useLayoutStyles = makeStyles({
  panel: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  row: {
    display: "flex",
    height: ui.row.medium,
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalL,
    paddingInline: tokens.spacingHorizontalL,
  },
  panels: {
    display: "flex",
    height: "100%",
    minWidth: "0",
    alignItems: "stretch",
    gap: tokens.spacingHorizontalL,
    overflowX: "auto",
  },
  caption: {
    position: "relative",
    flex: "none",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
  },
  button: {
    "&:focus-visible": {
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  text: {
    color: tokens.colorNeutralForeground1,
    "&::after": {
      content: '""',
      position: "absolute",
      insetInline: "0",
      bottom: tokens.spacingVerticalXS,
      height: ui.marker.hairline,
      backgroundColor: tokens.colorNeutralForeground1,
    },
  },
  pluginBottomPanelHostText: {
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
  },
  closePanel: {
    marginLeft: "auto",
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
  },
});

/** Whether any plugin contributes a bottom panel — the toggle only shows then. */
export const useHasBottomPanels = (): boolean => {
  useWorkbenchGeneration();
  return listBottomPanels().length > 0;
};

/** A plugin's `openBottomPanel(id)` opens the region even while it is hidden. */
export const useBottomPanelOpenRequests = (onOpen: () => void): void => {
  useEffect(
    () =>
      subscribeBottomPanelHost(() => {
        if (getBottomPanelOpenRequest()) onOpen();
      }),
    [onOpen],
  );
};

interface PluginBottomPanelHostProps {
  /** The shell owns visibility (⌥J, the title-bar toggle). */
  onClose: () => void;
}

/**
 * VS Code panel (L00): caps panel tabs over the active contribution. Plugins
 * register via `api.panels.register({ position: "bottom", ... })`; the shell
 * places this region under the editor and sizes it.
 */
export const PluginBottomPanelHost = ({
  onClose,
}: PluginBottomPanelHostProps): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  useWorkbenchGeneration();
  const panels = listBottomPanels();
  const [selectedId, setSelectedId] = useState<string | null>(
    () => getBottomPanelOpenRequest()?.id ?? null,
  );

  useEffect(
    () =>
      subscribeBottomPanelHost(() => {
        const request = getBottomPanelOpenRequest();
        if (request) setSelectedId(request.id);
      }),
    [],
  );

  if (panels.length === 0) return null;

  const active = panels.find((panel) => panel.id === selectedId) ?? panels[0] ?? null;
  const PanelRender = active?.render;

  return (
    <section className={layoutStyles.panel} aria-label="Panel" data-shell-region="panel">
      <div className={layoutStyles.row}>
        <TabList
          aria-label="Panels"
          selectedValue={active?.id}
          onTabSelect={(_, data) => setSelectedId(String(data.value))}
        >
          {panels.map((panel) => (
            <Tab key={panel.id} value={panel.id}>
              {panel.title}
            </Tab>
          ))}
        </TabList>
        <Tooltip content="Close Panel" relationship="label">
          <Button
            className={layoutStyles.closePanel}
            onClick={onClose}
            appearance="subtle"
            size="small"
            aria-label="Close Panel"
            icon={<DismissRegular aria-hidden />}
          />
        </Tooltip>
      </div>
      <div role="tabpanel" aria-label={active?.title} className={layoutStyles.scrollArea}>
        {PanelRender ? <PanelRender /> : null}
      </div>
    </section>
  );
};
