import {
  EditorRenderer,
  FreeLayoutEditorProvider,
  type FreeLayoutPluginContext,
  type FreeLayoutProps,
  useListenEvents,
  usePlaygroundTools,
  type WorkflowNodeProps,
  WorkflowNodeRenderer,
} from "@flowgram.ai/free-layout-editor";
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  Tooltip,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { apiErrorMessage } from "@/api/errors";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { useIsActiveEditor } from "@/app/shell/activeEditor";
import { WorkbenchOperationState } from "@/components/workbench/WorkbenchOperationState";
import { fitGraphToPane } from "@/lib/fit-graph-to-pane";
import { ui } from "@/lib/ui-tokens";
import { useResearchStyles } from "./researchStyles";
import "@flowgram.ai/free-layout-editor/index.css";

import {
  ArrowSyncRegular,
  CheckmarkRegular,
  CircleHintRegular,
  DataPieRegular,
  DismissCircleRegular,
  MoreHorizontalRegular,
  PauseCircleRegular,
} from "@fluentui/react-icons";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { RendererProps, RendererSnapshot } from "@/app/types";
import { GraphSearch } from "./GraphSearch";
import { GraphViewMenu } from "./GraphViewMenu";
import { DEFAULT_GRAPH_VIEW, projectGraphView, revealGraphNode, roleStyles } from "./graph-view";
import { KnowledgeAudit } from "./KnowledgeAudit";
import { auditKnowledge, type KnowledgeAuditContext } from "./knowledge-audit";
import {
  knowledgeLineage,
  projectKnowledgeMap,
  projectResearchMap,
  toResearchGraph,
} from "./knowledge-map";
import { knowledgeClassOf } from "./knowledgeClass";
import { knowledgeClassIcon, mapClassColor } from "./knowledgeClassIcon";
import { MAP_SHAPE_SIZE } from "./map-layout";
import { knowledgeGraphQueryOptions, knowledgeNoteQueryOptions } from "./queries";
import { type MapNode, type ResearchMap, STATEFUL } from "./research-map";
import { DocumentPanel, reasoningLabel, reasoningTone } from "./research-ui";
import "@/styles/flowgram.css";
import { type NodeProgress, nodeProgress } from "./node-progress";

const progressIcons = {
  waiting: CircleHintRegular,
  partial: DataPieRegular,
  running: ArrowSyncRegular,
  complete: CheckmarkRegular,
  failed: DismissCircleRegular,
  blocked: PauseCircleRegular,
};

const CanvasContext = createContext({
  progress: new Map<string, NodeProgress>(),
  selected: "",
  select: (_id: string) => {},
  open: (_id: string) => {},
  visible: (_id: string): boolean => true,
  hide: (_id: string) => {},
  focus: (_id: string) => {},
  anchor: "",
});
const registries = Object.entries(MAP_SHAPE_SIZE).map(([type, size]) => ({
  type,
  meta: { size },
}));
const roleRules = [...roleStyles]
  .map(
    ([role, style]) =>
      `.molab-map-edge.molab-role-${role}{--molab-arrow-color:${style.color};--molab-arrow-dash:${style.dash}}`,
  )
  .join("");
const LINE_COLORS = {
  default: "var(--colorNeutralForeground3)",
  selected: "var(--colorBrandStroke1)",
  hovered: "var(--colorBrandStroke1)",
  drawing: "var(--colorBrandStroke1)",
  flowing: "var(--colorBrandStroke1)",
  error: "var(--colorStatusDangerForeground1)",
  hidden: "transparent",
};

const Body = ({ shape, data }: { shape: string; data: MapNode }) => {
  const mapStyles = useResearchStyles();

  const TypeIcon = knowledgeClassIcon(knowledgeClassOf(data));
  const badge = (
    <span className={mapStyles.mapType}>
      <TypeIcon fontSize={ui.icon.small} aria-hidden />
      {data.cls}
    </span>
  );
  if (shape === "question")
    return (
      <>
        {badge}
        <strong className={mapStyles.serif}>{data.title}</strong>
        <small>{data.excerpt}</small>
      </>
    );
  if (shape === "card" && data.state)
    return (
      <>
        <div className={mapStyles.row}>{badge}</div>
        <strong>{data.title}</strong>
        <small className={mapStyles[reasoningTone(data)]}>{reasoningLabel(data)}</small>
      </>
    );
  if (shape === "card")
    return (
      <>
        <div className={mapStyles.row}>{badge}</div>
        <strong>{data.title}</strong>
        <small>{data.note}</small>
      </>
    );
  return (
    <div className={mapStyles.row}>
      <TypeIcon className={mapStyles.typeIcon} fontSize={ui.icon.regular} aria-hidden />
      <span>{data.title}</span>
    </div>
  );
};

const RelationNode = ({ node }: WorkflowNodeProps) => {
  const mapStyles = useResearchStyles();

  const { selected, select, open, visible, hide, focus, anchor, progress } =
    useContext(CanvasContext);
  useListenEvents(node.onExtInfoChange);
  const data = node.getExtInfo() as MapNode;
  const shape = String(node.flowNodeType);
  const status = progress.get(node.id);
  const Icon = status && progressIcons[status.phase];
  return (
    <WorkflowNodeRenderer
      node={node}
      className={mergeClasses(
        mapStyles.mapNode,
        shape === "question"
          ? mapStyles.mapQuestion
          : shape === "card"
            ? mapStyles.mapCard
            : mapStyles.mapPill,
        selected === node.id && mapStyles.mapSelected,
        !visible(node.id) && mapStyles.mapHidden,
        !!data.state && data.cls === "Hypothesis" && mapStyles[reasoningTone(data)],
      )}
      portClassName={mapStyles.mapPort}
    >
      <Menu openOnContext>
        <MenuTrigger disableButtonEnhancement>
          <Button
            appearance="subtle"
            type="button"
            tabIndex={visible(node.id) ? 0 : -1}
            data-progress={status?.phase}
            style={
              {
                textAlign: "left",
                "--molab-node-type-color": mapClassColor(data.cls),
                "--molab-node-fill": status && `${100 * status.fraction}%`,
              } as CSSProperties
            }
            aria-label={[`${data.cls}: ${data.title}`, status?.label].filter(Boolean).join(" · ")}
            aria-pressed={selected === node.id}
            className={mapStyles.mapContent}
            title={[status?.label, "Click to preview · double-click to open the page"]
              .filter(Boolean)
              .join(" · ")}
            onClick={(event) => {
              event.stopPropagation();
              select(node.id);
            }}
            onDoubleClick={(event) => {
              event.stopPropagation();
              open(node.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                select(node.id);
              }
            }}
          >
            <Body shape={shape} data={data} />
            {Icon && (
              <Icon aria-hidden className={mapStyles.progressIcon} fontSize={ui.icon.small} />
            )}
          </Button>
        </MenuTrigger>
        <MenuPopover className={mapStyles.mapMenu} data-graph-controls="true">
          <MenuList>
            <MenuItem onClick={() => focus(node.id)}>Focus here</MenuItem>
            <MenuItem disabled={anchor === node.id} onClick={() => hide(node.id)}>
              Hide node
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </WorkflowNodeRenderer>
  );
};

const ZoomPill = ({ children }: { children: ReactNode }) => {
  const mapStyles = useResearchStyles();

  const tools = usePlaygroundTools();
  return (
    <div className={mergeClasses(mapStyles.pill, mapStyles.zoom)}>
      <Button type="button" aria-label="Zoom out" onClick={() => tools.zoomout()}>
        −
      </Button>
      <span>{Math.round(tools.zoom * 100)}%</span>
      <Button type="button" aria-label="Zoom in" onClick={() => tools.zoomin()}>
        +
      </Button>
      <Button type="button" onClick={() => tools.fitView()}>
        Fit
      </Button>
      {children}
    </div>
  );
};

const MapView = ({
  map,
  progress,
  graph,
  auditGraph,
  auditContext,
  snapshot,
  focus,
  onOpenPage,
}: {
  map: ResearchMap;
  progress: Map<string, NodeProgress>;
  graph: KnowledgeGraphResponse;
  auditGraph: KnowledgeGraphResponse;
  auditContext: KnowledgeAuditContext;
  snapshot: RendererSnapshot;
  focus?: string;
  onOpenPage: (id: string) => void;
}) => {
  const mapStyles = useResearchStyles();

  const instance = useId();
  const scope = `[data-research-map=${JSON.stringify(instance)}]`;
  const [selection, setSelection] = useState({ id: focus ?? "", locate: Boolean(focus) });
  const [view, setView] = useState(DEFAULT_GRAPH_VIEW);
  const projection = useMemo(() => projectGraphView(map, view), [map, view]);
  const selected = selection.id;
  const [auditOpen, setAuditOpen] = useState(false);
  const [canvasRevision, setCanvasRevision] = useState(0);
  const select = useCallback((id: string) => {
    setAuditOpen(false);
    setSelection({ id, locate: false });
  }, []);
  const onCanvasReady = useCallback(() => setCanvasRevision((value) => value + 1), []);
  useEffect(() => {
    if (focus) setSelection({ id: focus, locate: true });
  }, [focus]);
  const locate = (id: string) => {
    const node = map.nodes.find((node) => node.id === id);
    if (!node) return;
    setView((current) => revealGraphNode(map, current, node));
    setAuditOpen(false);
    setSelection({ id, locate: true });
  };
  const hide = (id: string) => {
    if (view.focus?.anchor === id) return;
    setView((current) => ({ ...current, hiddenNodes: [...new Set([...current.hiddenNodes, id])] }));
    if (selected === id) select("");
  };
  const focusHere = (id: string) => {
    setView((current) => ({
      ...current,
      focus: {
        anchor: id,
        direction: current.focus?.direction ?? "both",
        depth: current.focus?.depth ?? 1,
      },
    }));
    select(id);
  };
  const auditNodes = useMemo(() => {
    const entitySources = new Set(
      auditGraph.edges.filter((edge) => edge.kind === "ref").map((edge) => edge.source),
    );
    return auditGraph.nodes.filter(
      (node) => node.cls in STATEFUL || entitySources.has(node.relPath),
    );
  }, [auditGraph]);
  // Reuse cached fields, and resolve entity source cards only on audit demand.
  const auditDetails = useQueries({
    queries: auditNodes.map((node) => ({
      ...knowledgeNoteQueryOptions(node.relPath),
      enabled: auditOpen,
    })),
  });
  const audit = auditOpen
    ? auditKnowledge(auditGraph, {
        fields: {
          ...auditContext.fields,
          ...Object.fromEntries(
            auditNodes.flatMap((node, index) =>
              auditDetails[index]?.data?.fields
                ? [[node.relPath, auditDetails[index].data.fields]]
                : [],
            ),
          ),
        },
        cardsByPath: {
          ...auditContext.cardsByPath,
          ...Object.fromEntries(
            auditNodes.flatMap((node, index) =>
              auditDetails[index]?.data
                ? [[node.relPath, auditDetails[index].data.cards ?? []]]
                : [],
            ),
          ),
        },
      })
    : { issues: [], uncheckedHypotheses: [] };
  const auditErrors = auditNodes.flatMap((node, index) =>
    auditDetails[index]?.error
      ? [{ path: node.relPath, error: String(auditDetails[index].error) }]
      : [],
  );
  const activeEditor = useIsActiveEditor();
  useEffect(() => {
    if (!activeEditor) return;
    const clear = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !(event.target instanceof Element && event.target.closest("[data-graph-controls]"))
      )
        select("");
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, [activeEditor, select]);
  const editor = useRef<FreeLayoutPluginContext | null>(null);
  const built = useMemo(() => toResearchGraph(map), [map]);
  const shape = JSON.stringify([
    built.nodes.map((node) => [node.id, node.type, node.meta.position, node.data.state]),
    built.edges,
  ]);
  useEffect(() => {
    const document = editor.current?.document;
    if (!document || document.disposed) return;
    for (const node of built.nodes) document.getNode(node.id)?.updateExtInfo(node.data);
  }, [built]);
  const active = projection.visible.has(selected) ? selected : "";
  useEffect(() => {
    const ctx = editor.current;
    if (
      !selection.id ||
      !selection.locate ||
      !projection.visible.has(selection.id) ||
      !ctx ||
      ctx.document.disposed ||
      !canvasRevision
    )
      return;
    const target = ctx.document.getNode(selection.id);
    if (!target) return;
    const viewport = ctx.playground.config.getClientBounds();
    // Leave the document preview its existing space: right on desktop, bottom on narrow screens.
    ctx.playground.config.scrollToView({
      entities: [target],
      zoom: 1,
      scrollToCenter: true,
      scrollDelta:
        viewport.width >= ui.viewportPx.large
          ? { x: ui.graph.focusOffset, y: 0 }
          : { x: 0, y: viewport.height * ui.graph.focusFraction },
    });
    setSelection((current) => (current === selection ? { ...current, locate: false } : current));
  }, [selection, canvasRevision, projection.visible]);
  const lineage = useMemo(() => knowledgeLineage(graph, active), [graph, active]);
  const node = map.nodes.find((entry) => entry.id === active);
  // The canvas keeps the complete layout and viewport. Visibility only changes
  // nodes and original edges; the engine never manufactures paths across hidden nodes.
  const visibleEdges = new Set(projection.edges);
  const arrows = map.edges
    .flatMap((edge, index) =>
      visibleEdges.has(edge) ? [`${scope} .molab-arrow-${index}{display:block}`] : [],
    )
    .join("");
  return (
    <CanvasContext.Provider
      value={{
        progress,
        selected: active,
        select,
        open: onOpenPage,
        visible: (id) => projection.visible.has(id),
        hide,
        focus: focusHere,
        anchor: view.focus?.anchor ?? "",
      }}
    >
      <div className={mapStyles.view} data-research-map={instance}>
        <style>{roleRules + arrows}</style>
        <GraphCanvas key={shape} built={built} editor={editor} onReady={onCanvasReady}>
          <ZoomPill>
            <span className={mapStyles.rule} aria-hidden="true" />
            <GraphViewMenu
              map={map}
              view={view}
              projection={projection}
              selected={active}
              onChange={setView}
            />
            <Menu>
              <Tooltip content="Project actions" relationship="label">
                <MenuTrigger disableButtonEnhancement>
                  <Button
                    type="button"
                    className={mapStyles.mapMenuTrigger}
                    aria-label="Project actions"
                  >
                    <MoreHorizontalRegular fontSize={ui.icon.regular} aria-hidden="true" />
                  </Button>
                </MenuTrigger>
              </Tooltip>
              <MenuPopover className={mapStyles.mapMenu} data-graph-controls="true">
                <MenuList>
                  <MenuItem onClick={() => setAuditOpen(true)}>Check evidence</MenuItem>
                </MenuList>
              </MenuPopover>
            </Menu>
          </ZoomPill>
        </GraphCanvas>
        <GraphSearch nodes={map.nodes} hidden={projection.hidden} onSelect={locate} />
        {projection.visible.size === 0 && (
          <div className={mergeClasses(mapStyles.card, mapStyles.now)} role="status">
            <EmptyState
              density="compact"
              title="No visible documents"
              action={<Button onClick={() => setView(DEFAULT_GRAPH_VIEW)}>Clear filter</Button>}
            />
          </div>
        )}
        {view.focus && (
          <div className={mapStyles.focusNotice}>
            <span>
              Focused on{" "}
              {map.nodes.find((item) => item.id === view.focus?.anchor)?.title ?? "document"}
            </span>
            <Button
              type="button"
              aria-label="Exit focus"
              onClick={() => setView((current) => ({ ...current, focus: null }))}
            >
              Show project graph
            </Button>
          </div>
        )}
        {auditOpen && (
          <KnowledgeAudit
            result={audit}
            graph={auditGraph}
            loading={auditDetails.some((detail) => detail.isFetching)}
            errors={auditErrors}
            onRetry={() => {
              for (const detail of auditDetails) if (detail.isError) void detail.refetch();
            }}
            onSelect={locate}
            onClose={() => setAuditOpen(false)}
          />
        )}
        {!auditOpen && node && (
          <DocumentPanel
            key={node.id}
            node={node}
            map={map}
            graph={graph}
            snapshot={snapshot}
            lineage={lineage}
            onOpenOutside={onOpenPage}
            onOpen={select}
            onOpenPage={() => onOpenPage(node.id)}
            onFocus={() => focusHere(node.id)}
            onHide={() => hide(node.id)}
            canHide={view.focus?.anchor !== node.id}
            onClose={() => select("")}
          />
        )}
      </div>
    </CanvasContext.Provider>
  );
};

const GraphCanvas = ({
  built,
  editor,
  onReady,
  children,
}: {
  built: ReturnType<typeof toResearchGraph>;
  editor: { current: FreeLayoutPluginContext | null };
  onReady: () => void;
  children: ReactNode;
}) => {
  const mapStyles = useResearchStyles();

  const [props] = useState<FreeLayoutProps>(() => ({
    initialData: structuredClone(built),
    nodeRegistries: registries,
    readonly: true,
    background: false,
    nodeEngine: { enable: false },
    variableEngine: { enable: false },
    materials: { renderDefaultNode: RelationNode },
    lineColor: LINE_COLORS,
    isHideArrowLine: () => false,
    setLineClassName: (_ctx, line) =>
      `molab-map-edge molab-role-${line.lineData?.role} molab-arrow-${line.lineData?.index}`,
    onInit: (ctx) => {
      editor.current = ctx;
    },
    onAllLayersRendered: (ctx) => {
      editor.current = ctx;
      if (ctx.document.disposed) return;
      ctx.document.getAllEdges().forEach((line) => {
        line.updateUIState({ shrink: 0, strokeWidth: ui.graph.edgeWidth });
      });
      fitGraphToPane(ctx).then(() => {
        if (editor.current === ctx && !ctx.document.disposed) onReady();
      });
    },
    onDispose: (ctx) => {
      if (editor.current === ctx) editor.current = null;
    },
  }));
  return (
    <FreeLayoutEditorProvider {...props}>
      <EditorRenderer className={mapStyles.editor} />
      {children}
    </FreeLayoutEditorProvider>
  );
};

export const KnowledgeRelations = ({ selection: target, snapshot }: RendererProps) => {
  const mapStyles = useResearchStyles();

  const graph = useQuery(knowledgeGraphQueryOptions());
  const nav = useNavigationState(snapshot);
  const project = snapshot.projects.find(
    (project) => target.objectType === "project" && project.id === target.objectId,
  );
  const scoped = useMemo(
    () => projectKnowledgeMap(graph.data ?? { nodes: [], edges: [] }, project?.path),
    [graph.data, project?.path],
  );
  const runSources = useMemo(
    () =>
      new Set(
        graph.data?.edges
          .filter((edge) => edge.kind === "ref" && edge.target.includes("/run/"))
          .map((edge) => edge.source),
      ),
    [graph.data],
  );
  const heads = useMemo(
    () =>
      scoped.nodes.filter(
        (node) =>
          node.cls in STATEFUL ||
          ["Goal", "Todo", "Milestone"].includes(node.cls) ||
          runSources.has(node.id),
      ),
    [scoped, runSources],
  );
  const details = useQueries({
    queries: heads.map((node) => ({
      ...knowledgeNoteQueryOptions(node.id),
      refetchInterval: runSources.has(node.id) ? 30_000 : (false as const),
    })),
  });
  const progress = new Map<string, NodeProgress>();
  for (const detail of details) {
    const value = detail.data && nodeProgress(detail.data);
    if (value && detail.data) progress.set(detail.data.relPath, value);
  }
  const fields = Object.fromEntries(
    heads.flatMap((node, index) =>
      details[index]?.data?.fields ? [[node.id, details[index].data?.fields]] : [],
    ),
  );
  const cardsByPath = Object.fromEntries(
    heads.flatMap((node, index) =>
      details[index]?.data ? [[node.id, details[index].data.cards ?? []]] : [],
    ),
  );
  const auditGraph = useMemo(() => {
    const ids = new Set(scoped.nodes.map((node) => node.id));
    return {
      nodes: scoped.nodes,
      edges: (graph.data?.edges ?? []).filter(
        (edge) => ids.has(edge.source) && (edge.kind !== "document" || ids.has(edge.target)),
      ),
    };
  }, [scoped, graph.data]);
  const map = projectResearchMap(graph.data ?? { nodes: [], edges: [] }, project?.path, fields);
  const pending = graph.isPending;
  return (
    <section className={mapStyles.workspace} aria-label="Knowledge Map">
      <div className={mapStyles.stage}>
        <div className={mapStyles.view}>
          {pending ? (
            <WorkbenchOperationState kind="loading" title="Loading the knowledge map" />
          ) : graph.isError ? (
            <ErrorBar
              sentence="Could not load the knowledge map."
              detail={apiErrorMessage(graph.error, "Graph request failed")}
            />
          ) : map.nodes.length === 0 ? (
            <EmptyState
              title="No documents in the knowledge map"
              action={
                <Button onClick={() => nav.setSelection({ objectType: "knowledge", objectId: "" })}>
                  Open knowledge
                </Button>
              }
            />
          ) : (
            <MapView
              key={project?.id}
              map={map}
              progress={progress}
              snapshot={snapshot}
              graph={graph.data ?? { nodes: [], edges: [] }}
              auditGraph={auditGraph}
              auditContext={{ fields, cardsByPath }}
              focus={target.objectType === "project" ? target.pluginFocus : undefined}
              onOpenPage={(id) => nav.setSelection({ objectType: "knowledge", objectId: id })}
            />
          )}
        </div>
      </div>
    </section>
  );
};
