/**
 * The knowledge map on its canvas: every document a node of one size, and the
 * links of the selected document only. The canvas keeps the whole layout and
 * viewport; selecting, hiding and focusing change what is shown on it.
 */

import {
  EditorRenderer,
  FreeLayoutEditorProvider,
  type FreeLayoutPluginContext,
  type FreeLayoutProps,
  usePlaygroundTools,
  type WorkflowNodeProps,
  WorkflowNodeRenderer,
} from "@flowgram.ai/free-layout-editor";
import "@flowgram.ai/free-layout-editor/index.css";
import "@/styles/flowgram.css";
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  Text,
  tokens,
} from "@fluentui/react-components";
import {
  createContext,
  type JSX,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ZoomControls } from "@/app/components/entity/ZoomTools";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { fitGraphToPane } from "@/lib/fit-graph-to-pane";
import { useWorkbenchTheme } from "@/lib/ui-theme";
import { ui } from "@/lib/ui-tokens";
import { StateMark } from "./documentState";
import { roleStyles } from "./graph-view";
import { type MapLineData, toResearchGraph } from "./knowledge-map";
import { knowledgeClassOf } from "./knowledgeClass";
import { knowledgeClassIcon } from "./knowledgeClassIcon";
import { LANE_LINE, LaneLine } from "./LaneLine";
import { MAP_NODE_SIZE } from "./map-layout";
import type { MapEdge, MapNode, ResearchMap } from "./research-map";

const useStyles = makeStyles({
  frame: {
    position: "absolute",
    inset: 0,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  editor: { height: "100%", width: "100%" },
  port: { display: "none" },
  hidden: { display: "none" },
  node: {
    display: "grid",
    gridTemplateColumns: `${ui.glyph.large} minmax(0, 1fr) auto`,
    alignItems: "center",
    justifyContent: "stretch",
    columnGap: tokens.spacingHorizontalS,
    width: `${MAP_NODE_SIZE.width}px`,
    height: `${MAP_NODE_SIZE.height}px`,
    maxWidth: "none",
    paddingBlock: 0,
    paddingInline: tokens.spacingHorizontalMNudge,
    textAlign: "left",
  },
  selected: {
    ...shorthands.borderColor(tokens.colorBrandStroke1),
    backgroundColor: tokens.colorBrandBackground2,
  },
  icon: { fontSize: ui.glyph.large, color: tokens.colorNeutralForeground3 },
  title: {
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
    lineHeight: tokens.lineHeightBase200,
  },
  quiet: { color: tokens.colorNeutralForeground3 },
});

interface CanvasState {
  selected: string;
  /** The selected document and what it is linked to; empty while none is selected. */
  near: ReadonlySet<string>;
  visible: ReadonlySet<string>;
  /** The document the view is focused on: it cannot be hidden. */
  anchor: string;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onFocus: (id: string) => void;
  onHide: (id: string) => void;
}
const CanvasContext = createContext<CanvasState | null>(null);

const DocumentNode = ({ node }: WorkflowNodeProps): JSX.Element | null => {
  const styles = useStyles();
  const canvas = useContext(CanvasContext);
  if (!canvas) return null;
  const doc = node.getExtInfo() as MapNode;
  const Icon = knowledgeClassIcon(knowledgeClassOf(doc));
  const selected = canvas.selected === node.id;
  const visible = canvas.visible.has(node.id);
  return (
    <WorkflowNodeRenderer
      node={node}
      className={visible ? undefined : styles.hidden}
      portClassName={styles.port}
    >
      <Menu openOnContext>
        <MenuTrigger disableButtonEnhancement>
          <Button
            className={mergeClasses(styles.node, selected && styles.selected)}
            aria-label={`${doc.cls}: ${doc.title}`}
            aria-pressed={selected}
            title={`${doc.cls}: ${doc.title}`}
            onClick={(event) => {
              event.stopPropagation();
              canvas.onSelect(node.id);
            }}
            onDoubleClick={() => canvas.onOpen(node.id)}
          >
            <Icon aria-hidden className={styles.icon} />
            <Text
              className={mergeClasses(
                styles.title,
                canvas.near.size > 0 && !canvas.near.has(node.id) && styles.quiet,
              )}
            >
              {doc.title}
            </Text>
            <StateMark state={doc.state} />
          </Button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={() => canvas.onOpen(node.id)}>Open</MenuItem>
            <MenuItem onClick={() => canvas.onFocus(node.id)}>Focus</MenuItem>
            <MenuItem disabled={canvas.anchor === node.id} onClick={() => canvas.onHide(node.id)}>
              Hide
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    </WorkflowNodeRenderer>
  );
};

const ToolsBridge = ({ onTools }: { onTools: (tools: ZoomControls) => void }): null => {
  const tools = usePlaygroundTools();
  const easing = !useReducedMotion();
  const latest = useRef({ tools, onTools });
  latest.current = { tools, onTools };
  const zoomPercent = Math.round(tools.zoom * 100);
  useEffect(() => {
    latest.current.onTools({
      zoomPercent,
      zoomIn: () => latest.current.tools.zoomin(easing),
      zoomOut: () => latest.current.tools.zoomout(easing),
      fit: () => void latest.current.tools.fitView(easing),
    });
  }, [zoomPercent, easing]);
  return null;
};

const LINE_COLORS: FreeLayoutProps["lineColor"] = {
  default: tokens.colorNeutralForeground3,
  selected: tokens.colorBrandStroke1,
  hovered: tokens.colorBrandStroke1,
  drawing: tokens.colorBrandStroke1,
  flowing: tokens.colorBrandStroke1,
  error: tokens.colorStatusDangerForeground1,
  hidden: "transparent",
};
const ROLE_RULES = [...roleStyles]
  .map(
    ([role, style]) =>
      `.molab-map-edge.molab-role-${role}{--molab-arrow-color:${style.color};--molab-arrow-dash:${style.dash}}`,
  )
  .join("");

/** The engine reads its document once, so a changed layout mounts a new one. */
const Engine = ({
  map,
  onContext,
  onTools,
}: {
  map: ResearchMap;
  onContext: (ctx: FreeLayoutPluginContext | null) => void;
  onTools: (tools: ZoomControls) => void;
}): JSX.Element => {
  const styles = useStyles();
  const dotColor = useWorkbenchTheme().colorNeutralStroke2;
  const [props] = useState<FreeLayoutProps>(() => ({
    initialData: structuredClone(toResearchGraph(map)),
    nodeRegistries: [{ type: "document", meta: { size: MAP_NODE_SIZE } }],
    readonly: true,
    background: { dotColor, dotOpacity: ui.graph.gridOpacity },
    nodeEngine: { enable: false },
    variableEngine: { enable: false },
    materials: { renderDefaultNode: DocumentNode },
    lineColor: LINE_COLORS,
    isHideArrowLine: () => false,
    setLineRenderType: (_ctx, line) =>
      (line.lineData as MapLineData).lanes.length > 0 ? LANE_LINE : undefined,
    setLineClassName: (_ctx, line) => {
      const { role, index } = line.lineData as MapLineData;
      return `molab-map-edge molab-role-${role} molab-arrow-${index}`;
    },
    onInit: (ctx) => {
      ctx.document.linesManager.registerContribution(LaneLine);
    },
    onAllLayersRendered: (ctx) => {
      if (ctx.document.disposed) return;
      for (const line of ctx.document.getAllEdges())
        line.updateUIState({ shrink: 0, strokeWidth: ui.graph.edgeWidth });
      void fitGraphToPane(ctx).then(() => {
        if (!ctx.document.disposed) onContext(ctx);
      });
    },
    onDispose: () => onContext(null),
  }));
  return (
    <FreeLayoutEditorProvider {...props}>
      <EditorRenderer className={styles.editor} />
      <ToolsBridge onTools={onTools} />
    </FreeLayoutEditorProvider>
  );
};

export interface MapCanvasProps
  extends Pick<CanvasState, "visible" | "anchor" | "onOpen" | "onFocus" | "onHide"> {
  map: ResearchMap;
  /** The links the filters leave. */
  edges: readonly MapEdge[];
  selected: string;
  onSelect: (id: string) => void;
  /** Bring this document into view; a new object asks again. */
  locate: { id: string } | null;
  onTools: (tools: ZoomControls) => void;
}

export const MapCanvas = ({
  map,
  edges,
  selected,
  locate,
  onTools,
  ...rest
}: MapCanvasProps): JSX.Element => {
  const styles = useStyles();
  const instance = useId();
  const easing = !useReducedMotion();
  const [ctx, setCtx] = useState<FreeLayoutPluginContext | null>(null);
  const shown = useMemo(
    () => new Set(edges.filter((edge) => edge.from === selected || edge.to === selected)),
    [edges, selected],
  );
  const near = useMemo(
    () =>
      new Set(selected ? [selected, ...[...shown].flatMap((edge) => [edge.from, edge.to])] : []),
    [shown, selected],
  );
  const shape = JSON.stringify([map.nodes.map((node) => node.id), map.edges]);
  useEffect(() => {
    if (!ctx || ctx.document.disposed) return;
    for (const node of map.nodes) ctx.document.getNode(node.id)?.updateExtInfo(node);
  }, [ctx, map]);
  useEffect(() => {
    if (!locate || !ctx || ctx.document.disposed) return;
    const node = ctx.document.getNode(locate.id);
    if (node)
      void ctx.playground.config.scrollToView({
        entities: [node],
        zoom: 1,
        scrollToCenter: true,
        easing,
      });
  }, [ctx, locate, easing]);
  const scope = `[data-research-map=${JSON.stringify(instance)}]`;
  const lines = map.edges
    .flatMap((edge, index) =>
      shown.has(edge) ? [`${scope} .molab-arrow-${index}{display:block}`] : [],
    )
    .join("");
  return (
    <CanvasContext.Provider value={{ ...rest, selected, near }}>
      <div data-research-map={instance} className={styles.frame}>
        <style>{ROLE_RULES + lines}</style>
        <Engine key={shape} map={map} onContext={setCtx} onTools={onTools} />
      </div>
    </CanvasContext.Provider>
  );
};
