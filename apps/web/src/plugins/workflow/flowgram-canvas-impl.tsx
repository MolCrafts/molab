import { ui } from "@/lib/ui-tokens";
import "@/styles/flowgram.css";

import {
  EditorRenderer,
  FreeLayoutEditorProvider,
  type FreeLayoutProps,
  useClientContext,
  useNodeRender,
  usePlaygroundTools,
  type WorkflowNodeProps,
  WorkflowNodeRenderer,
} from "@flowgram.ai/free-layout-editor";
import {
  Button,
  Dialog,
  DialogBody,
  DialogSurface,
  DialogTitle,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import "@flowgram.ai/free-layout-editor/index.css";

import {
  AddRegular,
  ArrowRedoRegular,
  ArrowUndoRegular,
  FullScreenMaximizeRegular,
  LayerRegular,
  SubtractRegular,
} from "@fluentui/react-icons";
import { createContext, type JSX, useContext, useEffect, useMemo, useRef, useState } from "react";
import { normalizeStatus, type StatusTone, statusSpec } from "@/app/status/vocabulary";
import { type WorkflowNodeProps as NodeChromeProps, WorkflowNode } from "@/components/workbench";
import {
  buildFlowgramDocument,
  type FlowgramDocument,
  type FlowgramNodeData,
} from "@/components/workflow/flowgram-document";
import type { TaskGraphJson } from "@/components/workflow/task-graph-ir";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { fitGraphToPane } from "@/lib/fit-graph-to-pane";
import { useWorkbenchTheme } from "@/lib/ui-theme";

const useLayoutStyles = makeStyles({
  content: {
    position: "relative",
  },
  button: {
    position: "absolute",
    right: `calc(-1 * ${tokens.spacingHorizontalS})`,
    bottom: `calc(-1 * ${tokens.spacingVerticalS})`,
    ...shorthands.borderStyle("solid"),
  },
  icon: {
    height: ui.glyph.tiny,
    width: ui.glyph.tiny,
  },
  overlay: {
    position: "absolute",
    right: tokens.spacingHorizontalM,
    bottom: tokens.spacingVerticalM,
    zIndex: ui.layer.sticky,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalXS,
  },
  flowgramCanvasControlsIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  detail: {
    marginInline: tokens.spacingHorizontalXS,
    height: ui.glyph.regular,
    width: ui.marker.hairline,
    backgroundColor: tokens.colorNeutralStroke2,
  },
  caption: {
    minWidth: ui.prose.number,
    textAlign: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  flowgramCanvasContent: {
    position: "relative",
    height: "100%",
    width: "100%",
  },
  flowgramCanvasContent2: {
    height: "100%",
    width: "100%",
  },
  flowgramCanvasContent3: {
    opacity: 0,
  },
  layingOutWorkflow: {
    position: "absolute",
    inset: "0",
    zIndex: ui.layer.overlay,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  dialogSurface: {
    display: "flex",
    height: ui.viewport.tall,
    maxWidth: ui.measure.document,
    flexDirection: "column",
  },
  dialogTitle: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  flowgramCanvasIcon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    color: tokens.colorNeutralForeground2,
  },
  text: {
    color: tokens.colorNeutralForeground2,
  },
  body: { display: "flex", flex: 1, minHeight: 0, flexDirection: "column" },
  flowgramCanvasContent4: {
    minHeight: "0",
    flex: "1",
  },
});

/**
 * Node display data keyed by task id. flowgram drops arbitrary node `data` for
 * registry-less generic nodes, so we carry it ourselves and `NodeCard` looks it
 * up by the (reliable) node id via this context.
 */
const NodeDataContext = createContext<Map<string, Partial<FlowgramNodeData>>>(new Map());

/** What a live canvas says about a node: its title, status, execution readout, selection. */
export type NodeReadout = Pick<NodeChromeProps, "title" | "status" | "execution" | "selected">;

/**
 * Live readouts keyed by task id. Updating them re-renders the node bodies and
 * keeps the canvas, its layout and its viewport mounted.
 */
const ReadoutContext = createContext<ReadonlyMap<string, NodeReadout> | undefined>(undefined);

/**
 * Lets a `SubWorkflow` node ask the canvas to open its inner graph in a
 * read-only drill-down dialog. Undefined outside a `FlowgramCanvas`.
 */
const SubworkflowExpandContext = createContext<
  ((taskId: string, inner: TaskGraphJson) => void) | undefined
>(undefined);

export interface FlowgramCanvasProps {
  document: FlowgramDocument;
  /** Live presentation only. Updating readouts keeps the canvas and viewport mounted. */
  nodeReadouts?: ReadonlyMap<string, NodeReadout>;
  /** Called with a task id when its node is clicked. */
  onNodeClick?: (taskId: string) => void;
  /**
   * A task to keep in view, such as the one running now. When the whole graph
   * fits only below a readable zoom, the canvas shows this node at 100%,
   * centred, and centres it again each time `focus` changes; a graph that fits
   * readably is left fitted.
   */
  focus?: string | null;
  /**
   * Auto-layout settings: `rankdir` "TB" lays the graph out top to bottom
   * (default "LR"); `ranksep` and `nodesep` set the gaps between ranks and
   * between nodes of a rank, in pixels.
   */
  layout?: { rankdir?: "LR" | "TB"; ranksep?: number; nodesep?: number };
  /** When true the canvas is editable (drag / connect / add / remove). */
  editable?: boolean;
  /**
   * Fires on user edits with the current document (editable mode only).
   * Receives `null` when the undo stack is empty again (discard / undo-all)
   * so the host can clear its dirty flag — mount-time auto-layout never
   * counts as an edit.
   */
  onChange?: (document: FlowgramDocument | null) => void;
  /**
   * A workflow definition (L06): no status anywhere — neutral nodes, grey links,
   * outline ports. A run's canvas leaves this off and keeps its colours.
   */
  definition?: boolean;
  /**
   * Hands the canvas tools to a host toolbar (L06) instead of drawing the
   * floating overlay; called again whenever the zoom changes. The provider does
   * not re-render its children with the host, so the host draws the toolbar.
   */
  onTools?: (tools: CanvasTools) => void;
  className?: string;
}

/** What a toolbar can do to the canvas. */
export interface CanvasTools {
  editable: boolean;
  zoomPercent: number;
  undo: () => void;
  redo: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
}

const DefinitionContext = createContext(false);

/**
 * Canvas node body — shared {@link WorkflowNode} chrome inside flowgram's
 * `WorkflowNodeRenderer` (ports / drag stay with flowgram).
 */
const NodeCard = ({ onNodeClick }: { onNodeClick?: (taskId: string) => void }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const render = useNodeRender();
  const definition = useContext(DefinitionContext);
  const nodeDataById = useContext(NodeDataContext);
  const expandSubworkflow = useContext(SubworkflowExpandContext);
  const data = nodeDataById.get(render.id) ?? {};
  const taskId = data.taskId ?? render.id;
  const readout = useContext(ReadoutContext)?.get(taskId);
  const role = (data.role ?? "task") as "input" | "output" | "task";
  // A definition has no status; a run's canvas shows each task's.
  const status = definition ? null : (readout?.status ?? data.status ?? "pending");
  const parallel = data.parallel ?? false;
  const subworkflow = data.subworkflow;
  const failed = status !== null && normalizeStatus(status) === "failed";
  const error = failed ? data.error : undefined;
  const displayStatus = status === null ? null : statusSpec(status).word;
  const titleTip = `${taskId} · ${role}${parallel ? " · parallel ×N" : ""}${subworkflow ? " · subworkflow" : ""}${displayStatus ? ` · ${displayStatus}` : ""}${error ? `\n${error}` : ""}`;

  return (
    <div className={layoutStyles.content} title={titleTip}>
      <WorkflowNode
        title={readout?.title ?? data.title ?? taskId}
        execution={readout?.execution}
        selected={readout?.selected}
        taskType={data.taskType ?? data.subtitle ?? null}
        status={status}
        canvasRole={role}
        subworkflow={Boolean(subworkflow)}
        error={error}
        density="compact"
        onActivate={onNodeClick ? () => onNodeClick(taskId) : undefined}
      />
      {subworkflow && expandSubworkflow && (
        <Tooltip content={`Open inner workflow of ${taskId}`} relationship="label">
          <Button
            className={layoutStyles.button}
            onClick={(event) => {
              event.stopPropagation();
              expandSubworkflow(taskId, subworkflow);
            }}
            appearance="subtle"
            size="small"
            aria-label={`Open inner workflow of ${taskId}`}
            icon={<LayerRegular className={layoutStyles.icon} />}
          />
        </Tooltip>
      )}
    </div>
  );
};

/**
 * Canvas controls overlay — zoom out / level / zoom in / fit, plus undo-redo in
 * editable mode. Rendered INSIDE the provider so it can reach the playground
 * tools and history service. Motion respects `prefers-reduced-motion`.
 */
const FlowgramCanvasControls = ({ editable }: { editable: boolean }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const tools = usePlaygroundTools();
  const ctx = useClientContext();
  const reducedMotion = useReducedMotion();
  const easing = !reducedMotion;
  const zoomPct = Math.round((tools.zoom ?? 1) * 100);

  return (
    <div className={layoutStyles.overlay}>
      {editable && (
        <>
          <Tooltip content="Undo" relationship="label">
            <Button
              onClick={() => ctx.history.undo()}
              appearance="subtle"
              size="small"
              aria-label="Undo"
              icon={<ArrowUndoRegular className={layoutStyles.flowgramCanvasControlsIcon} />}
            />
          </Tooltip>
          <Tooltip content="Redo" relationship="label">
            <Button
              onClick={() => ctx.history.redo()}
              appearance="subtle"
              size="small"
              aria-label="Redo"
              icon={<ArrowRedoRegular className={layoutStyles.flowgramCanvasControlsIcon} />}
            />
          </Tooltip>
          <span aria-hidden="true" className={layoutStyles.detail} />
        </>
      )}
      <Tooltip content="Zoom out" relationship="label">
        <Button
          onClick={() => tools.zoomout(easing)}
          appearance="subtle"
          size="small"
          aria-label="Zoom out"
          icon={<SubtractRegular className={layoutStyles.flowgramCanvasControlsIcon} />}
        />
      </Tooltip>
      <span aria-live="polite" className={layoutStyles.caption}>
        {zoomPct}%
      </span>
      <Tooltip content="Zoom in" relationship="label">
        <Button
          onClick={() => tools.zoomin(easing)}
          appearance="subtle"
          size="small"
          aria-label="Zoom in"
          icon={<AddRegular className={layoutStyles.flowgramCanvasControlsIcon} />}
        />
      </Tooltip>
      <Tooltip content="Fit to view" relationship="label">
        <Button
          onClick={() => tools.fitView(easing)}
          appearance="subtle"
          size="small"
          aria-label="Fit to view"
          icon={<FullScreenMaximizeRegular className={layoutStyles.flowgramCanvasControlsIcon} />}
        />
      </Tooltip>
    </div>
  );
};

/**
 * flowgram's toJSON() drops each node's own data (config, task type) and each
 * edge's kind; an edited document gets them back from the document it was
 * built from, by id, or saving it cannot rebuild the workflow (L06).
 */
const withOwnData = (edited: FlowgramDocument, source: FlowgramDocument): FlowgramDocument => {
  const nodeData = new Map(source.nodes.map((node) => [node.id, node.data]));
  const edgeOf = new Map(
    source.edges.map((edge) => [`${edge.sourceNodeID}->${edge.targetNodeID}`, edge]),
  );
  return {
    ...edited,
    nodes: edited.nodes.map((node) => ({
      ...node,
      data: { ...(nodeData.get(node.id) ?? {}), ...(node.data ?? {}) } as FlowgramNodeData,
    })),
    edges: edited.edges.map((edge) => {
      const own = edgeOf.get(`${edge.sourceNodeID}->${edge.targetNodeID}`);
      return own ? { ...own, ...edge, kind: edge.kind ?? own.kind } : edge;
    }),
  };
};

/** Below this zoom a node's readout (status, progress, elapsed) cannot be read. */
const READABLE_ZOOM = ui.graph.readableZoom;

/** Keeps `focus` in view at a readable zoom once the layout has settled (inside the provider). */
const FocusBridge = ({ focus, ready }: { focus: string; ready: boolean }): null => {
  const ctx = useClientContext();
  const easing = !useReducedMotion();
  // Decided once, from the fitted layout: whether the whole graph is readable as fitted.
  const fitsRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!ready) return;
    fitsRef.current ??= ctx.playground.config.zoom >= READABLE_ZOOM;
    const node = ctx.document.getNode(focus);
    if (fitsRef.current || !node) return;
    void ctx.playground.config.scrollToView({
      entities: [node],
      zoom: 1,
      scrollToCenter: true,
      easing,
    });
  }, [ctx, focus, ready, easing]);
  return null;
};

/** Publishes the live playground tools to the host (inside the provider). */
const CanvasToolsBridge = ({
  editable,
  onTools,
}: {
  editable: boolean;
  onTools: (tools: CanvasTools) => void;
}): null => {
  const tools = usePlaygroundTools();
  const ctx = useClientContext();
  const easing = !useReducedMotion();
  const toolsRef = useRef(tools);
  toolsRef.current = tools;
  const historyRef = useRef(ctx.history);
  historyRef.current = ctx.history;
  const onToolsRef = useRef(onTools);
  onToolsRef.current = onTools;
  const zoomPercent = Math.round((tools.zoom ?? 1) * 100);
  useEffect(() => {
    onToolsRef.current({
      editable,
      zoomPercent,
      undo: () => historyRef.current.undo(),
      redo: () => historyRef.current.redo(),
      zoomIn: () => toolsRef.current.zoomin(easing),
      zoomOut: () => toolsRef.current.zoomout(easing),
      fit: () => toolsRef.current.fitView(easing),
    });
  }, [editable, zoomPercent, easing]);
  return null;
};

export const FlowgramCanvas = ({
  document,
  nodeReadouts,
  onNodeClick,
  focus,
  layout,
  editable = false,
  onChange,
  definition = false,
  onTools,
  className,
}: FlowgramCanvasProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  // Callbacks are reached through refs so they are NOT memo deps: a parent that
  // passes inline handlers (e.g. onNodeClick) would otherwise rebuild
  // `editorProps` on every render — and rebuilding it reloads `initialData` into
  // flowgram, discarding any in-progress node drag. Keep editorProps stable per
  // (document, editable).
  const onNodeClickRef = useRef(onNodeClick);
  onNodeClickRef.current = onNodeClick;
  // Read when the layout runs, like the callbacks: a new object does not reload the document.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // Layout also moves nodes. Start recording user edits after it completes.
  const layoutSettledRef = useRef(false);
  // The document the canvas was built from, for `withOwnData`.
  const sourceRef = useRef(document);
  sourceRef.current = document;
  // Visual gate: keep a solid mask up while coarse-grid → dagre still jumps.
  // Ref for dirty tracking; state for the overlay (ref alone cannot re-render).
  const [layoutReady, setLayoutReady] = useState(false);
  // The dot grid is drawn as SVG attributes, which cannot read a CSS variable: pass the
  // theme's quiet stroke so the dots stay faint on the dark canvas as on the light one.
  const dotColor = useWorkbenchTheme().colorNeutralStroke2;

  const editorProps = useMemo<FreeLayoutProps>(() => {
    // Resolve each edge's status so its colour/animation tracks the run. An edge
    // feeds its target, so it takes the target node's status unless the link
    // itself carries a more specific one. `running` target → flowing animation.
    const nodeStatusById = new Map(document.nodes.map((n) => [n.id, n.data.status ?? "pending"]));
    // An edge is coloured by its status's tone; it flows while that status runs.
    const edgeStatusByKey = new Map<string, { tone: StatusTone; flowing: boolean }>();
    // A definition's links are all neutral: no key resolves, so every line is "none".
    for (const edge of definition ? [] : document.edges) {
      const explicit = edge.data?.status ?? edge.status;
      const raw =
        explicit && explicit !== "pending" ? explicit : nodeStatusById.get(edge.targetNodeID);
      const spec = statusSpec(raw);
      edgeStatusByKey.set(`${edge.sourceNodeID}->${edge.targetNodeID}`, {
        tone: spec.tone,
        flowing: spec.key === "running",
      });
    }
    const lineStatus = (line: {
      from?: { id?: string };
      to?: { id?: string };
      info?: { from?: string; to?: string };
    }): { tone: StatusTone; flowing: boolean } => {
      const from = line.from?.id ?? line.info?.from;
      const to = line.to?.id ?? line.info?.to;
      return edgeStatusByKey.get(`${from}->${to}`) ?? { tone: "none", flowing: false };
    };

    return {
      background: { dotColor, dotOpacity: ui.graph.gridOpacity },
      readonly: !editable,
      initialData: document,
      nodeRegistries: [],
      // Arrow colour follows status (default grey, blue while flowing, red on
      // error); `setLineClassName` adds the per-status class the stylesheet uses
      // to recolour the gradient stops by the status's tone.
      lineColor: {
        hidden: "transparent",
        default: "var(--colorNeutralForeground2)",
        drawing: "var(--colorBrandStroke1)",
        hovered: "var(--colorBrandStroke1)",
        selected: "var(--colorBrandStroke1)",
        error: "var(--colorStatusDangerForeground1)",
        flowing: "var(--colorBrandForeground1)",
      },
      isFlowingLine: (_ctx, line) => lineStatus(line).flowing,
      setLineClassName: (_ctx, line) => `molab-edge-${lineStatus(line).tone}`,
      // Generic nodes: one input and one output port, so links connect without
      // a custom registry. Top to bottom, they sit on the top and bottom edges.
      getNodeDefaultRegistry(type) {
        if (layoutRef.current?.rankdir !== "TB") return { type, meta: {} };
        return {
          type,
          meta: {
            defaultPorts: [
              { type: "input", location: "top" },
              { type: "output", location: "bottom" },
            ],
          },
        };
      },
      materials: {
        renderDefaultNode: (props: WorkflowNodeProps) => (
          <WorkflowNodeRenderer node={props.node}>
            <NodeCard onNodeClick={(id) => onNodeClickRef.current?.(id)} />
          </WorkflowNodeRenderer>
        ),
      },
      // Auto-layout and useClientContext()
      // resolve HistoryService via inversify. With history off, readonly canvases
      // throw "No matching bindings found for serviceIdentifier: HistoryService".
      // Undo chrome stays gated on `editable`; we only need the binding + clear().
      history: { enable: true },
      // Node engine / content-change dirty tracking only in editable mode.
      ...(editable
        ? {
            nodeEngine: { enable: true },
            onContentChange(ctx) {
              if (!layoutSettledRef.current) return;
              // A drag is not an edit: positions are laid out on every load.
              const current = ctx.document.toJSON();
              if (!ctx.history.canUndo()) {
                onChangeRef.current?.(null);
                return;
              }
              onChangeRef.current?.(
                withOwnData(current as unknown as FlowgramDocument, sourceRef.current),
              );
            },
          }
        : {}),
      async onAllLayersRendered(ctx) {
        await ctx.tools.autoLayout(
          layoutRef.current ? { layoutConfig: layoutRef.current } : undefined,
        );
        if (ctx.document.disposed) return;
        await fitGraphToPane(ctx);
        if (ctx.document.disposed) return;
        ctx.history.clear();
        layoutSettledRef.current = true;
        setLayoutReady(true);
      },
    };
  }, [document, editable, definition, dotColor]);

  // Per-node display data keyed by id — buildFlowgramDocument already computed
  // role/status/parallel on each node, so just index it for NodeCard lookup.
  const nodeDataById = useMemo(
    () => new Map(document.nodes.map((n) => [n.id, n.data])),
    [document],
  );

  // Read-only drill-down: a SubWorkflow node's expand button opens its inner
  // graph in a dialog. The nested canvas is always read-only, regardless of the
  // outer `editable` (you view inner topology, you don't edit it here).
  const [expanded, setExpanded] = useState<{ taskId: string; inner: TaskGraphJson } | null>(null);
  const innerDocument = useMemo(
    () => (expanded ? buildFlowgramDocument(expanded.inner) : null),
    [expanded],
  );

  return (
    <SubworkflowExpandContext.Provider value={(taskId, inner) => setExpanded({ taskId, inner })}>
      <ReadoutContext.Provider value={nodeReadouts}>
        <DefinitionContext.Provider value={definition}>
          <NodeDataContext.Provider value={nodeDataById}>
            <div
              data-workflow-canvas=""
              className={mergeClasses(
                layoutStyles.flowgramCanvasContent,
                definition ? "molab-definition" : "",
                className ?? "",
              )}
            >
              <FreeLayoutEditorProvider {...editorProps}>
                {onTools ? <CanvasToolsBridge editable={editable} onTools={onTools} /> : null}
                {focus ? <FocusBridge focus={focus} ready={layoutReady} /> : null}
                <div
                  className={mergeClasses(
                    layoutStyles.flowgramCanvasContent2,
                    !layoutReady && layoutStyles.flowgramCanvasContent3,
                  )}
                  aria-hidden={!layoutReady}
                >
                  <EditorRenderer />
                </div>
                {onTools ? null : <FlowgramCanvasControls editable={editable} />}
                {!layoutReady && (
                  <div
                    role="status"
                    className={layoutStyles.layingOutWorkflow}
                    aria-busy="true"
                    aria-label="Laying out workflow"
                  />
                )}
              </FreeLayoutEditorProvider>
            </div>
          </NodeDataContext.Provider>
        </DefinitionContext.Provider>
      </ReadoutContext.Provider>

      <Dialog open={expanded !== null} onOpenChange={(_, { open }) => !open && setExpanded(null)}>
        <DialogSurface className={layoutStyles.dialogSurface}>
          <DialogBody className={layoutStyles.body}>
            <DialogTitle className={layoutStyles.dialogTitle}>
              <LayerRegular className={layoutStyles.flowgramCanvasIcon} />
              {expanded?.taskId}
              <span className={layoutStyles.text}>· inner workflow</span>
              {expanded?.inner.name && (
                <span className={layoutStyles.text}>({expanded.inner.name})</span>
              )}
            </DialogTitle>
            <div className={layoutStyles.flowgramCanvasContent4}>
              {innerDocument && <FlowgramCanvas document={innerDocument} definition={definition} />}
            </div>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </SubworkflowExpandContext.Provider>
  );
};
