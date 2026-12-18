import {
  Button,
  createFocusOutlineStyle,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  makeStyles,
  OverlayDrawer,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Group, Panel, Separator, useDefaultLayout } from "react-resizable-panels";
import { useLocation, useNavigate } from "react-router-dom";
import { activeNeedsAuth, apiErrorMessage, shouldShowFailure } from "@/api/errors";
import { UserMenu } from "@/app/auth";
import { useCompareSet } from "@/app/compare/useCompareSet";
import { Breadcrumb } from "@/app/entities/Breadcrumb";
import { buildTrail } from "@/app/entities/breadcrumbTrail";
import { GlobalCommandPalette } from "@/app/entities/GlobalCommandPalette";
import { experimentPath, projectPath } from "@/app/entities/paths";
import { RemoteConnectDialog } from "@/app/layout/RemoteConnectDialog";
import {
  dismissRemoteAuth,
  noteRemoteAuthState,
  remoteNeedsCode,
  requestRemoteAuth,
  setRemoteAuthFallback,
  subscribeRemoteAuth,
} from "@/app/layout/remoteAuthPrompt";
import { NavigationRail } from "@/app/navigation/NavigationRail";
import { getNavigationContribution } from "@/app/navigation/sections";
import { CenterPanel } from "@/app/panels/CenterPanel";
import { LeftPanel } from "@/app/panels/LeftPanel";
import { PreviewBody, PreviewOverlay } from "@/app/preview/Preview";
import { PreviewProvider } from "@/app/preview/PreviewContext";
import { type PreviewTarget, previewOverlaysEditor } from "@/app/preview/target";
import { EditorTabStrip } from "@/app/shell/EditorTabStrip";
import { EditorActionsSlotProvider } from "@/app/shell/editorActions";
import { focusShellRegion } from "@/app/shell/focusRegions";
import { ConnectionBanner } from "@/app/shell/MobileChrome";
import { useShellLayout } from "@/app/shell/shellLayout";
import { TitleBar } from "@/app/shell/TitleBar";
import { useEditorTabs } from "@/app/shell/useEditorTabs";
import { useShellSignals } from "@/app/shell/useShellSignals";
import { EntityExpansionProvider } from "@/app/state/entityExpansion";
import type {
  InspectorTarget,
  LeftPanelView,
  Selection,
  ServedWorkspaceSummary,
  WorkspaceSnapshot,
} from "@/app/types";
import { NotificationHost } from "@/components/notifications/NotificationHost";
import { WorkbenchStatusStrip } from "@/components/workbench";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { buildMolabRefIndex } from "@/lib/entity-linkify";
import { MolabRefIndexContext } from "@/lib/molab-ref-context";
import { listStatusBarItems, useWorkbenchGeneration } from "@/plugins/contributions/workbench";
import { setHostActions } from "@/plugins/host_actions";
import { usePluginPreferencesGeneration } from "@/plugins/preferences";
import { CommandKeymap, runCommand } from "@/plugins/ui/CommandKeymap";
import {
  PluginBottomPanelHost,
  useBottomPanelOpenRequests,
  useHasBottomPanels,
} from "@/plugins/ui/PluginBottomPanelHost";

interface AppShellProps {
  leftPanelView: LeftPanelView;
  selection: Selection | null;
  snapshot: WorkspaceSnapshot;
  inspectorTarget: InspectorTarget;
  isRefreshing: boolean;
  loadError?: Error | null;
  onLeftPanelViewChange: (view: LeftPanelView) => void;
  onSelectionChange: (selection: Selection) => void;
  onInspectorTargetChange: (target: InspectorTarget) => void;
  onOpenWorkspace: (path: string, options?: { createIfMissing?: boolean }) => Promise<void>;
  onCreateDirectory: (path: string) => void;
  onCreateFile: (path: string) => void;
  onExpandDirectory?: (dirPath: string) => void;
  onExpandProject?: (projectId: string) => void;
  onExpandExperiment?: (projectId: string, experimentId: string) => void;
  isProjectExpanded?: (projectId: string) => boolean;
  isExperimentExpanded?: (projectId: string, experimentId: string) => boolean;
  /** Bumps after refresh clears lazy entity caches — TreeView re-hydrates open folders. */
  dataEpoch?: number;
  onWorkspaceRefresh: () => void;
  onActiveRefresh: () => void;
}

/** Breadcrumb kinds that name an entity: their trail needs no workspace segment. */
const ENTITY_CRUMBS: ReadonlySet<string> = new Set(["project", "experiment", "run"]);

const SIDE_BAR_SIZE = { min: "200px", max: "384px" };
const PANEL_SIZE = { default: "220px", min: "120px", max: "60%" };
/** Below this width (and above phones) the side bar opens as a drawer. */
const DOCKED_SIDE_BAR_MIN = 1024;

const useStyles = makeStyles({
  skip: {
    position: "absolute",
    top: tokens.spacingVerticalXS,
    left: tokens.spacingHorizontalS,
    zIndex: 2,
    padding: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorNeutralBackground1,
    transform: "translateY(-200%)",
    "&:focus": { transform: "none" },
  },
  shell: {
    display: "flex",
    flexDirection: "column",
    height: "100dvh",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  editor: { display: "flex", flexDirection: "column", height: "100%", minWidth: 0, minHeight: 0 },
  content: { flexGrow: 1, minHeight: 0, overflow: "hidden" },
  page: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
    overflow: "hidden",
  },
  row: { display: "flex", minHeight: 0, flexGrow: 1, overflow: "hidden" },
  drawerBody: { display: "flex", minHeight: 0, padding: 0 },
  group: { minHeight: 0, minWidth: 0, flexGrow: 1 },
  sidebar: { height: "100%", overflow: "hidden" },
  separator: {
    position: "relative",
    backgroundColor: tokens.colorNeutralStroke1,
    flexBasis: tokens.strokeWidthThick,
    ":focus-visible": { backgroundColor: tokens.colorBrandStroke1 },
    ...createFocusOutlineStyle(),
  },
});

export const AppShell = ({
  leftPanelView,
  selection,
  snapshot,
  inspectorTarget,
  isRefreshing,
  loadError,
  onLeftPanelViewChange,
  onSelectionChange,
  onInspectorTargetChange,
  onOpenWorkspace,
  onCreateDirectory,
  onCreateFile,
  onExpandDirectory,
  onExpandProject,
  onExpandExperiment,
  isProjectExpanded,
  isExperimentExpanded,
  dataEpoch = 0,
  onWorkspaceRefresh,
  onActiveRefresh,
}: AppShellProps): JSX.Element => {
  const styles = useStyles();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  /** The one Preview (L12): what a single click shows, over the editor. */
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const isMobile = useIsMobile();
  const isNarrow = useIsMobile(DOCKED_SIDE_BAR_MIN);
  const layout = useShellLayout();
  const editorTabs = useEditorTabs(selection, leftPanelView, snapshot);
  const hasPanels = useHasBottomPanels();
  const signals = useShellSignals();
  const navigate = useNavigate();
  const location = useLocation();
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  const [sideBarDrawerOpen, setSideBarDrawerOpen] = useState(false);
  useContributionGeneration();
  usePluginPreferencesGeneration();
  useWorkbenchGeneration();

  // VS Code: the activity bar switches the side bar, not the editor. A section
  // with a page of its own (Dashboard, Runs, Settings) opens it as a tab; an
  // explorer-only section just shows its explorer while a tab stays open. The
  // choice holds until the next navigation, then the side bar follows the
  // active editor again.
  const currentPath = `${location.pathname}${location.search}`;
  const [sideBarChoice, setSideBarChoice] = useState<{ view: LeftPanelView; path: string } | null>(
    null,
  );
  const sideBarView =
    sideBarChoice && sideBarChoice.path === currentPath ? sideBarChoice.view : leftPanelView;
  const railOnlyNavigation = getNavigationContribution(sideBarView).shellMode === "rail-only";

  const activeWorkspace = useMemo(
    () => snapshot.workspaces.find((w) => w.active) ?? snapshot.workspaces[0] ?? null,
    [snapshot.workspaces],
  );

  // Verification-code prompt. Probes open it; Esc dismisses until the host
  // is healthy again. A reconnect gesture always opens it. Do not close it
  // just because a later snapshot has not caught up yet.
  const [connectWorkspace, setConnectWorkspace] = useState<ServedWorkspaceSummary | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  useEffect(
    () =>
      subscribeRemoteAuth((workspace) => {
        setConnectWorkspace(workspace);
        setConnectOpen(true);
      }),
    [],
  );
  useEffect(() => {
    setRemoteAuthFallback(activeWorkspace);
    if (activeWorkspace) noteRemoteAuthState(activeWorkspace);
  }, [
    activeWorkspace,
    activeWorkspace?.key,
    activeWorkspace?.isRemote,
    activeWorkspace?.unreachable,
    activeWorkspace?.needsAuth,
  ]);
  useEffect(() => {
    if (!connectOpen || !connectWorkspace || !remoteNeedsCode(connectWorkspace)) return;
    const current = snapshot.workspaces.find((workspace) => workspace.key === connectWorkspace.key);
    if (current?.isRemote && !remoteNeedsCode(current)) {
      setConnectOpen(false);
    }
  }, [connectOpen, connectWorkspace, snapshot.workspaces]);

  const connectionTrouble = activeWorkspace?.needsAuth
    ? "Enter a verification code to reconnect."
    : activeWorkspace?.unreachable
      ? "Live updates are paused while MolAb reconnects."
      : null;

  /** Heartbeat / palette: re-auth if remote needs it, else hard reload. */
  const handleReconnect = useCallback(() => {
    if (activeWorkspace?.isRemote) {
      requestRemoteAuth(activeWorkspace, "gesture");
      return;
    }
    onWorkspaceRefresh();
  }, [activeWorkspace, onWorkspaceRefresh]);

  const sideBarDocked = !isMobile && !isNarrow;
  const toggleSideBar = useCallback(() => {
    if (sideBarDocked) layout.toggle("sideBarVisible");
    else if (isMobile) setMobileNavOpen((open) => !open);
    else setSideBarDrawerOpen((open) => !open);
  }, [isMobile, layout, sideBarDocked]);
  const openPanel = useCallback(() => layout.set("panelVisible", true), [layout]);

  // Off the docked layout a Preview replaces the navigation sheet / drawer.
  useEffect(() => {
    if (!previewTarget || sideBarDocked) return;
    setMobileNavOpen(false);
    setSideBarDrawerOpen(false);
  }, [previewTarget, sideBarDocked]);

  // The side-bar drawer (768–1023) closes on Esc like any overlay.
  useEffect(() => {
    if (!sideBarDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setSideBarDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sideBarDrawerOpen]);
  useBottomPanelOpenRequests(openPanel);

  useLayoutEffect(() => {
    setHostActions({
      reloadWindow: onWorkspaceRefresh,
      reloadActiveView: onActiveRefresh,
      reconnectRemote: () => {
        if (activeWorkspace?.isRemote) requestRemoteAuth(activeWorkspace, "gesture");
      },
      isRemote: () => Boolean(activeWorkspace?.isRemote),
      toggleSideBar,
      togglePanel: () => {
        if (hasPanels) layout.toggle("panelVisible");
      },
      hasPanel: () => hasPanels,
      closeEditor: editorTabs.closeActive,
      cycleEditor: editorTabs.cycle,
      focusRegion: (delta) => focusShellRegion(delta),
    });
  }, [
    activeWorkspace,
    onWorkspaceRefresh,
    onActiveRefresh,
    toggleSideBar,
    hasPanels,
    layout,
    editorTabs.closeActive,
    editorTabs.cycle,
  ]);

  const statusBarExtras = listStatusBarItems();

  const handleNavSelect = useCallback(
    (next: Selection): void => {
      onSelectionChange(next);
      setMobileNavOpen(false);
      setSideBarDrawerOpen(false);
    },
    [onSelectionChange],
  );

  const handleActivitySelect = useCallback(
    (view: LeftPanelView): void => {
      const contribution = getNavigationContribution(view);
      const hasPage = Boolean(contribution.landing) || contribution.shellMode === "rail-only";
      // Pushed out by a right surface (< 1280): bring the side bar back first.
      // Clicking the active section again hides the side bar (VS Code).
      if (sideBarDocked && view === sideBarView && !hasPage && layout.sideBarVisible) {
        layout.set("sideBarVisible", false);
        return;
      }
      if (sideBarDocked) layout.set("sideBarVisible", true);
      else if (!isMobile && !hasPage) setSideBarDrawerOpen(true);
      if (hasPage || editorTabs.state.tabs.length === 0) {
        setSideBarChoice(null);
        if (hasPage) {
          setMobileNavOpen(false);
          setSideBarDrawerOpen(false);
        }
        onLeftPanelViewChange(view);
        return;
      }
      setSideBarChoice({ view, path: currentPath });
    },
    [
      currentPath,
      editorTabs.state.tabs.length,
      isMobile,
      layout,
      onLeftPanelViewChange,
      sideBarDocked,
      sideBarView,
    ],
  );

  const activityBar = (
    <NavigationRail
      activeId={sideBarView}
      scopeKind={snapshot.serveScope?.kind}
      snapshot={snapshot}
      onSelect={handleActivitySelect}
      account={<UserMenu />}
    />
  );

  const navContent = loadError ? null : (
    <LeftPanel
      view={sideBarView}
      selection={selection}
      snapshot={snapshot}
      onSelect={sideBarDocked ? onSelectionChange : handleNavSelect}
      onOpenWorkspace={onOpenWorkspace}
      onCreateDirectory={onCreateDirectory}
      onCreateFile={onCreateFile}
      onExpandDirectory={onExpandDirectory}
      onExpandProject={onExpandProject}
      onExpandExperiment={onExpandExperiment}
      isProjectExpanded={isProjectExpanded}
      isExperimentExpanded={isExperimentExpanded}
      dataEpoch={dataEpoch}
      onRefresh={onWorkspaceRefresh}
    />
  );

  const centerContent = (
    <div className={styles.content}>
      {shouldShowFailure(loadError, {
        fetching: isRefreshing,
        needsAuth: activeNeedsAuth(snapshot.workspaces),
      }) && loadError ? (
        <ErrorBar
          sentence="Could not load workspace."
          detail={apiErrorMessage(loadError, "Workspace request failed")}
        />
      ) : (
        <CenterPanel
          selection={selection}
          snapshot={snapshot}
          leftPanelView={leftPanelView}
          inspectorTarget={inspectorTarget}
          onInspectorTargetChange={onInspectorTargetChange}
          onRefresh={onWorkspaceRefresh}
        />
      )}
    </div>
  );

  const { entries } = useCompareSet();
  const trail = useMemo(() => {
    const path = buildTrail(selection, leftPanelView, snapshot);
    const first = entries[0];
    if (
      leftPanelView !== "compare" ||
      !first ||
      !entries.every(
        (item) =>
          item.ref.workspaceKey === first.ref.workspaceKey &&
          item.ref.projectId === first.ref.projectId,
      )
    )
      return path;
    const project = {
      kind: "project" as const,
      label: first.projectName,
      to: projectPath(first.ref.projectId),
    };
    const experimentId = first.ref.kind === "project" ? null : first.ref.experimentId;
    if (
      !experimentId ||
      !entries.every(
        (item) => item.ref.kind !== "project" && item.ref.experimentId === experimentId,
      )
    )
      return [project, ...path];
    return [
      project,
      {
        kind: "experiment" as const,
        label: first.experimentName,
        to: experimentPath(first.ref.projectId, experimentId),
      },
      ...path,
    ];
  }, [selection, leftPanelView, snapshot, entries]);
  const activeTab = editorTabs.state.tabs.find((tab) => tab.key === editorTabs.state.activeKey);
  const overlayOpen = previewOverlaysEditor(previewTarget, activeTab ?? null);
  // Pinning or leaving the italic tab retires a peek that belonged to it.
  useEffect(() => {
    if (previewTarget && !activeTab?.preview) setPreviewTarget(null);
  }, [activeTab, previewTarget]);

  // Editor group: tab row (with the editor actions) · breadcrumb · the page.
  // The docked right slot stays beside the page until the Preview lands (L12).
  const editorMain = (
    <main
      id="editor-content"
      tabIndex={-1}
      className={styles.editor}
      aria-label="Editor"
      data-shell-region="editor"
    >
      {editorTabs.state.tabs.length > 0 ? (
        <EditorTabStrip
          state={editorTabs.state}
          snapshot={snapshot}
          onActivate={editorTabs.activate}
          onClose={editorTabs.close}
          onPin={editorTabs.pin}
          actionsRef={setActionsSlot}
        />
      ) : null}
      {trail.length > 0 && activeTab && (
        // Entity pages start at their project ("distil-mace-les › peo-gen0");
        // workspace pages start at "Workspace" ("Workspace › Runs").
        <Breadcrumb
          items={
            ENTITY_CRUMBS.has(trail[0]?.kind ?? "")
              ? trail
              : [{ kind: "section", label: "Workspace", to: "/projects" }, ...trail]
          }
        />
      )}
      {isMobile ? (
        <>
          {connectionTrouble ? <ConnectionBanner message={connectionTrouble} /> : null}
          <div className={styles.page}>{centerContent}</div>
        </>
      ) : (
        // The Preview overlays the page; it never reflows it (L12).
        <div className={styles.page}>
          {centerContent}
          <PreviewOverlay
            snapshot={snapshot}
            narrow={isNarrow}
            open={overlayOpen}
            onRefresh={onWorkspaceRefresh}
          />
        </div>
      )}
    </main>
  );

  const panelShown = hasPanels && layout.panelVisible && !isMobile;
  const panelLayout = useDefaultLayout({
    id: "molab.shell.v4.panel",
    panelIds: ["editor-main", "panel"],
    onlySaveAfterUserInteractions: true,
  });
  const editorColumn = panelShown ? (
    <Group
      id="molab-shell-panel"
      orientation="vertical"
      defaultLayout={panelLayout.defaultLayout}
      onLayoutChanged={panelLayout.onLayoutChanged}
      className={styles.sidebar}
    >
      <Panel id="editor-main" minSize="120px">
        {editorMain}
      </Panel>
      <Separator aria-label="Resize bottom panel" className={styles.separator} />
      <Panel
        id="panel"
        defaultSize={PANEL_SIZE.default}
        minSize={PANEL_SIZE.min}
        maxSize={PANEL_SIZE.max}
      >
        <PluginBottomPanelHost onClose={() => layout.set("panelVisible", false)} />
      </Panel>
    </Group>
  ) : (
    editorMain
  );

  // The Preview overlays the editor and never pushes the side bar out (L12).
  const sideBarShown = sideBarDocked && layout.sideBarVisible && !railOnlyNavigation;

  const sidebarLayout = useDefaultLayout({
    id: "molab.shell.v4",
    panelIds: sideBarShown ? ["sidebar", "editor"] : ["editor"],
    onlySaveAfterUserInteractions: true,
  });
  const workbench = isMobile ? (
    <div className={styles.page}>
      {editorMain}
      <OverlayDrawer
        position="start"
        open={mobileNavOpen}
        onOpenChange={(_, data) => setMobileNavOpen(data.open)}
        aria-label="Navigation"
      >
        <DrawerHeader>
          <DrawerHeaderTitle
            action={
              <Tooltip content="Close navigation" relationship="label">
                <Button
                  appearance="subtle"
                  aria-label="Close navigation"
                  icon={<DismissRegular />}
                  onClick={() => setMobileNavOpen(false)}
                />
              </Tooltip>
            }
          >
            Navigation
          </DrawerHeaderTitle>
        </DrawerHeader>
        <DrawerBody className={styles.drawerBody}>
          {activityBar}
          {!railOnlyNavigation && <div className={styles.group}>{navContent}</div>}
        </DrawerBody>
      </OverlayDrawer>
      <OverlayDrawer
        position="bottom"
        open={overlayOpen}
        onOpenChange={(_, data) => !data.open && setPreviewTarget(null)}
        aria-label="Preview"
      >
        <DrawerHeader>
          <DrawerHeaderTitle
            action={
              <Tooltip content="Close preview" relationship="label">
                <Button
                  appearance="subtle"
                  aria-label="Close preview"
                  icon={<DismissRegular />}
                  onClick={() => setPreviewTarget(null)}
                />
              </Tooltip>
            }
          >
            Preview
          </DrawerHeaderTitle>
        </DrawerHeader>
        <DrawerBody className={styles.drawerBody}>
          {previewTarget && (
            <PreviewBody
              target={previewTarget}
              snapshot={snapshot}
              onRefresh={onWorkspaceRefresh}
            />
          )}
        </DrawerBody>
      </OverlayDrawer>
    </div>
  ) : (
    <div className={styles.row}>
      {activityBar}
      <Group
        id="molab-shell"
        orientation="horizontal"
        defaultLayout={sidebarLayout.defaultLayout}
        onLayoutChanged={sidebarLayout.onLayoutChanged}
        className={styles.group}
      >
        {sideBarShown ? (
          <>
            <Panel
              id="sidebar"
              defaultSize={window.matchMedia("(min-width: 120rem)").matches ? "300px" : "264px"}
              minSize={SIDE_BAR_SIZE.min}
              maxSize={SIDE_BAR_SIZE.max}
            >
              <div className={styles.sidebar}>{navContent}</div>
            </Panel>
            <Separator aria-label="Resize side bar" className={styles.separator} />
          </>
        ) : null}
        <Panel id="editor">{editorColumn}</Panel>
      </Group>
      {/* 768–1023: the side bar opens over the editor and closes on choice / Esc. */}
      {!sideBarDocked && sideBarDrawerOpen && !railOnlyNavigation ? (
        <OverlayDrawer
          position="start"
          open={sideBarDrawerOpen}
          onOpenChange={(_, data) => setSideBarDrawerOpen(data.open)}
          aria-label="Side bar"
        >
          <DrawerHeader>
            <DrawerHeaderTitle
              action={
                <Tooltip content="Close side bar" relationship="label">
                  <Button
                    appearance="subtle"
                    aria-label="Close side bar"
                    icon={<DismissRegular />}
                    onClick={() => setSideBarDrawerOpen(false)}
                  />
                </Tooltip>
              }
            >
              Side bar
            </DrawerHeaderTitle>
          </DrawerHeader>
          <DrawerBody className={styles.drawerBody}>{navContent}</DrawerBody>
        </OverlayDrawer>
      ) : null}
    </div>
  );

  const expansion = useMemo(
    () => ({
      expandProject: (projectId: string) => onExpandProject?.(projectId),
      expandExperiment: (projectId: string, experimentId: string) =>
        onExpandExperiment?.(projectId, experimentId),
      isProjectExpanded: (projectId: string) => isProjectExpanded?.(projectId) ?? true,
      isExperimentExpanded: (projectId: string, experimentId: string) =>
        isExperimentExpanded?.(projectId, experimentId) ?? true,
    }),
    [onExpandProject, onExpandExperiment, isProjectExpanded, isExperimentExpanded],
  );

  return (
    <MolabRefIndexContext.Provider value={useMemo(() => buildMolabRefIndex(snapshot), [snapshot])}>
      <PreviewProvider
        target={previewTarget}
        onTargetChange={setPreviewTarget}
        workspaces={snapshot.workspaces}
        activeEditor={activeTab ?? null}
        onOpenInBackground={editorTabs.openInBackground}
      >
        <EditorActionsSlotProvider value={actionsSlot}>
          <EntityExpansionProvider value={expansion}>
            <CommandKeymap />
            <div className={styles.shell}>
              <Button
                className={styles.skip}
                onClick={() => {
                  const editor = document.getElementById("editor-content");
                  const firstRow = editor?.querySelector<HTMLElement>(
                    'table[aria-label="Runs"] tbody tr[tabindex]',
                  );
                  (firstRow ?? editor)?.focus();
                }}
              >
                Skip to content
              </Button>
              <TitleBar
                search={
                  <GlobalCommandPalette snapshot={snapshot} />
                }
                sideBarVisible={
                  sideBarDocked ? sideBarShown : isMobile ? mobileNavOpen : sideBarDrawerOpen
                }
                navigationLabel={isMobile ? "Open navigation" : "Toggle side bar"}
                onToggleSideBar={toggleSideBar}
                panelVisible={layout.panelVisible}
                onTogglePanel={
                  hasPanels && !isMobile ? () => layout.toggle("panelVisible") : undefined
                }
              />
              {workbench}
              <WorkbenchStatusStrip
                isRefreshing={isRefreshing}
                onRemoteIndexReady={onWorkspaceRefresh}
                activeWorkspace={activeWorkspace}
                onReconnect={handleReconnect}
                loadFailed={Boolean(
                  loadError ||
                    signals.runsUnavailable ||
                    (selection?.objectType === "project" &&
                      snapshot.projects.find((project) => project.id === selection.objectId)
                        ?.experimentsError),
                )}
                lastSyncedAt={signals.lastSyncedAt}
                counts={signals.counts}
                onOpenStatus={(status) => navigate(`/runs?status=${status}`)}
                extras={statusBarExtras.map((item) => (
                  <Button
                    appearance="subtle"
                    size="small"
                    key={item.id}
                    type="button"
                    title={item.tooltip ?? item.text}
                    onClick={() => {
                      if (item.command) runCommand(item.command);
                    }}
                  >
                    {item.text}
                  </Button>
                ))}
              />
              <NotificationHost />
              <RemoteConnectDialog
                workspace={connectWorkspace ?? activeWorkspace}
                open={connectOpen}
                onOpenChange={setConnectOpen}
                onDismiss={() => {
                  if (connectWorkspace) dismissRemoteAuth(connectWorkspace.key);
                }}
                onConnected={onWorkspaceRefresh}
              />
            </div>
          </EntityExpansionProvider>
        </EditorActionsSlotProvider>
      </PreviewProvider>
    </MolabRefIndexContext.Provider>
  );
};
