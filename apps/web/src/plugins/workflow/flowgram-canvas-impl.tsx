import { ui } from "@/lib/ui-tokens";
import "@/styles/flowgram.css";

import {
  EditorRenderer,
  FreeLayoutEditorProvider,
  type FreeLayoutProps,
  LineType,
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

import { LayerRegular } from "@fluentui/react-icons";
import { createContext, type JSX, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ZoomTools } from "@/app/components/entity/ZoomTools";
import { normalizeStatus, type StatusTone, statusSpec } from "@/app/status/vocabulary";
import { type WorkflowNodeProps as NodeChromeProps, WorkflowNode } from "@/components/workbench";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { fitGraphToPane } from "@/lib/fit-graph-to-pane";
import { useWorkbenchTheme } from "@/lib/ui-theme";
import {
  type FlowgramDocument,
  type FlowgramNodeData,
  LOOP_PORT,
  loopPortsOf,
  readingDocument,
} from "./flowgram-document";
import type { TaskGraphJson } from "./task-graph-ir";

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

/** What a live canvas says about a node: its title, status, detail line, selection. */
export type NodeReadout = Pick<NodeChromeProps, "title" | "status" | "note" | "selected">;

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
  /** Hands the canvas tools to the host's toolbar, and again whenever the zoom changes. */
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
  /** Centre one task at full size. */
  reveal: (taskId: string) => void;
}

/** Gaps between ranks and between the nodes of a rank, in px. */
const LAYOUT = { rankdir: "LR" as const, ranksep: 26, nodesep: 16 };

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
  // A definition has no status; a run's canvas shows each task's.
  const status = definition ? null : (readout?.status ?? data.status ?? "pending");
  const subworkflow = data.subworkflow;
  const failed = status !== null && normalizeStatus(status) === "failed";
  const error = failed ? data.error : undefined;
  const word = status === null ? null : statusSpec(status).word;
  const tip = [taskId, word].filter(Boolean).join(" · ") + (error ? `\n${error}` : "");

  return (
    <div className={layoutStyles.content} title={tip}>
      <WorkflowNode
        title={readout?.title ?? data.title ?? taskId}
        note={readout?.note}
        selected={readout?.selected}
        status={status}
        subworkflow={Boolean(subworkflow)}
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
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const onToolsRef = useRef(onTools);
  onToolsRef.current = onTools;
  const zoomPercent = Math.round((tools.zoom ?? 1) * 100);
  useEffect(() => {
    onToolsRef.current({
      editable,
      zoomPercent,
      undo: () => ctxRef.current.history.undo(),
      redo: () => ctxRef.current.history.redo(),
      zoomIn: () => toolsRef.current.zoomin(easing),
      zoomOut: () => toolsRef.current.zoomout(easing),
      fit: () => toolsRef.current.fitView(easing),
      reveal: (taskId) => {
        const node = ctxRef.current.document.getNode(taskId);
        if (!node) return;
        void ctxRef.current.playground.config.scrollToView({
          entities: [node],
          zoom: 1,
          scrollToCenter: true,
          easing,
        });
      },
    });
  }, [editable, zoomPercent, easing]);
  return null;
};

/** Lines take their colour from the readouts: redraw them when those change. */
const LinesBridge = (): null => {
  const { document } = useClientContext();
  const readouts = useContext(ReadoutContext);
  useEffect(() => {
    if (!readouts || document.disposed) return;
    for (const line of document.linesManager.getAllLines()) line.fireRender();
  }, [document, readouts]);
  return null;
};

export const FlowgramCanvas = ({
  document,
  nodeReadouts,
  onNodeClick,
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
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // Read when a line draws; `LinesBridge` redraws them when the readouts change.
  const readoutsRef = useRef(nodeReadouts);
  readoutsRef.current = nodeReadouts;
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
    // feeds its target, so it takes the target's live readout, else what the
    // document says. `running` target → flowing animation.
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
      const live = definition ? null : readoutsRef.current?.get(to ?? "")?.status;
      if (live) {
        const spec = statusSpec(live);
        return { tone: spec.tone, flowing: spec.key === "running" };
      }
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
      // A loop's link runs under the nodes, from port to port, with square corners.
      setLineRenderType: (_ctx, line) =>
        line.info?.fromPort === LOOP_PORT ? LineType.LINE_CHART : undefined,
      isFlowingLine: (_ctx, line) => lineStatus(line).flowing,
      setLineClassName: (_ctx, line) => `molab-edge-${lineStatus(line).tone}`,
      // Generic nodes: one input and one output port, so links connect without
      // a custom registry; the ends of a loop get a second one underneath.
      getNodeDefaultRegistry(type) {
        const loop = loopPortsOf(String(type));
        const under = { location: "bottom" as const, portID: LOOP_PORT };
        return {
          type,
          meta: {
            defaultPorts: [
              { type: "input" as const, location: "left" as const },
              { type: "output" as const, location: "right" as const },
              ...(loop.out ? [{ type: "output" as const, ...under }] : []),
              ...(loop.in ? [{ type: "input" as const, ...under }] : []),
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
        for (const line of ctx.document.linesManager.getAllLines())
          line.updateUIState({ shrink: 0 });
        await ctx.tools.autoLayout({ layoutConfig: LAYOUT });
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
  const [innerTools, setInnerTools] = useState<CanvasTools | null>(null);
  const innerDocument = useMemo(
    () => (expanded ? readingDocument(expanded.inner) : null),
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
                <LinesBridge />
                <div
                  className={mergeClasses(
                    layoutStyles.flowgramCanvasContent2,
                    !layoutReady && layoutStyles.flowgramCanvasContent3,
                  )}
                  aria-hidden={!layoutReady}
                >
                  <EditorRenderer />
                </div>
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
              <ZoomTools tools={innerTools} />
            </DialogTitle>
            <div className={layoutStyles.flowgramCanvasContent4}>
              {innerDocument && (
                <FlowgramCanvas
                  document={innerDocument}
                  definition={definition}
                  onTools={setInnerTools}
                />
              )}
            </div>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </SubworkflowExpandContext.Provider>
  );
};
