import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { DismissRegular, ShieldCheckmarkRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, useCallback, useEffect, useMemo, useState } from "react";
import { apiErrorMessage } from "@/api/errors";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { Muted, View, ViewBar } from "@/app/components/entity/view";
import { type ZoomControls, ZoomTools } from "@/app/components/entity/ZoomTools";
import { useIsActiveEditor } from "@/app/shell/activeEditor";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { RendererProps, RendererSnapshot } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench/WorkbenchOperationState";
import { ui } from "@/lib/ui-tokens";
import { DocumentPane } from "./DocumentPane";
import { GraphSearch } from "./GraphSearch";
import { ArrowSwatch, GraphViewMenu } from "./GraphViewMenu";
import { DEFAULT_GRAPH_VIEW, projectGraphView, revealGraphNode, roleStyles } from "./graph-view";
import { KnowledgeAudit } from "./KnowledgeAudit";
import { projectKnowledgeMap, projectResearchMap } from "./knowledge-map";
import { MapCanvas } from "./MapCanvas";
import { knowledgeGraphQueryOptions } from "./queries";
import type { ResearchMap } from "./research-map";
import { useKnowledgeAudit } from "./useKnowledgeAudit";

const NO_GRAPH: KnowledgeGraphResponse = { nodes: [], edges: [] };

const useStyles = makeStyles({
  stage: { position: "relative", flexGrow: 1, minHeight: 0 },
  empty: { position: "absolute", inset: 0, display: "grid", placeItems: "center" },
  action: { flexShrink: 0, whiteSpace: "nowrap" },
  focus: { minWidth: 0, overflow: "hidden", whiteSpace: "nowrap" },
  legend: {
    display: "flex",
    flexShrink: 0,
    whiteSpace: "nowrap",
    columnGap: tokens.spacingHorizontalL,
    [ui.media.stacked]: { display: "none" },
  },
  role: { display: "inline-flex", alignItems: "center", columnGap: tokens.spacingHorizontalSNudge },
});

/** The roles whose links are on the canvas now, as they are drawn. */
const Legend = ({ roles }: { roles: ReadonlySet<string> }): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.legend}>
      {[...roleStyles]
        .filter(([role]) => roles.has(role))
        .map(([role, { label }]) => (
          <span key={role} className={styles.role}>
            <ArrowSwatch role={role} />
            <Muted>{label}</Muted>
          </span>
        ))}
    </div>
  );
};

/** Escape clears the selection, unless a control of the view has used it. */
const useEscape = (clear: () => void): void => {
  const active = useIsActiveEditor();
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent): void => {
      const inControls =
        event.target instanceof Element && event.target.closest("[data-graph-controls]");
      if (event.key === "Escape" && !event.defaultPrevented && !inControls) clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, clear]);
};

const MapView = ({
  map,
  graph,
  scoped,
  snapshot,
  focus,
  onOpenPage,
}: {
  map: ResearchMap;
  graph: KnowledgeGraphResponse;
  /** The project's own documents and every link they make. */
  scoped: KnowledgeGraphResponse;
  snapshot: RendererSnapshot;
  focus?: string;
  onOpenPage: (id: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const [selected, setSelected] = useState(focus ?? "");
  const [located, setLocated] = useState(focus ? { id: focus } : null);
  const [view, setView] = useState(DEFAULT_GRAPH_VIEW);
  const [auditOpen, setAuditOpen] = useState(false);
  const [tools, setTools] = useState<ZoomControls | null>(null);
  const projection = useMemo(() => projectGraphView(map, view), [map, view]);
  const audit = useKnowledgeAudit(scoped, auditOpen);

  const select = useCallback((id: string) => {
    setAuditOpen(false);
    setSelected(id);
  }, []);
  const clear = useCallback(() => select(""), [select]);
  useEscape(clear);
  useEffect(() => {
    if (!focus) return;
    setSelected(focus);
    setLocated({ id: focus });
  }, [focus]);

  const locate = (id: string): void => {
    const node = map.nodes.find((entry) => entry.id === id);
    if (!node) {
      onOpenPage(id);
      return;
    }
    setView((current) => revealGraphNode(map, current, node));
    select(id);
    setLocated({ id });
  };
  const hide = (id: string): void => {
    setView((current) => ({ ...current, hiddenNodes: [...new Set([...current.hiddenNodes, id])] }));
    if (selected === id) clear();
  };
  const focusOn = (id: string): void => {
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

  const active = projection.visible.has(selected) ? selected : "";
  const node = map.nodes.find((entry) => entry.id === active);
  const anchor = map.nodes.find((entry) => entry.id === view.focus?.anchor);
  const drawn = new Set(
    projection.edges
      .filter((edge) => edge.from === active || edge.to === active)
      .map((edge) => edge.role),
  );
  return (
    <View>
      <ViewBar
        end={
          <>
            <Legend roles={drawn} />
            <ZoomTools tools={tools} />
          </>
        }
      >
        <GraphSearch nodes={map.nodes} hidden={projection.hidden} onSelect={locate} />
        <GraphViewMenu
          map={map}
          view={view}
          projection={projection}
          selected={active}
          onChange={setView}
        />
        <Button
          size="small"
          appearance="subtle"
          icon={<ShieldCheckmarkRegular />}
          className={styles.action}
          onClick={() => setAuditOpen(true)}
        >
          Check evidence
        </Button>
        {anchor && (
          <Button
            size="small"
            appearance="subtle"
            icon={<DismissRegular />}
            iconPosition="after"
            className={styles.focus}
            aria-label={`Leave the focus on ${anchor.title}`}
            onClick={() => setView((current) => ({ ...current, focus: null }))}
          >
            Focused on {anchor.title}
          </Button>
        )}
      </ViewBar>
      <div className={styles.stage}>
        <MapCanvas
          map={map}
          edges={projection.edges}
          visible={projection.visible}
          selected={active}
          anchor={view.focus?.anchor ?? ""}
          locate={located}
          onTools={setTools}
          onSelect={select}
          onOpen={onOpenPage}
          onFocus={focusOn}
          onHide={hide}
        />
        {projection.visible.size === 0 && (
          <div className={styles.empty} role="status">
            <EmptyState
              density="compact"
              title="No visible documents"
              action={<Button onClick={() => setView(DEFAULT_GRAPH_VIEW)}>Clear filter</Button>}
            />
          </div>
        )}
      </div>
      {auditOpen && (
        <KnowledgeAudit
          result={audit.result}
          graph={scoped}
          loading={audit.loading}
          errors={audit.errors}
          onRetry={audit.retry}
          onSelect={locate}
          onClose={() => setAuditOpen(false)}
        />
      )}
      {!auditOpen && node && (
        <DocumentPane
          key={node.id}
          node={node}
          graph={graph}
          snapshot={snapshot}
          canHide={view.focus?.anchor !== node.id}
          onOpen={locate}
          onOpenPage={() => onOpenPage(node.id)}
          onFocus={() => focusOn(node.id)}
          onHide={() => hide(node.id)}
          onClose={clear}
        />
      )}
    </View>
  );
};

export const KnowledgeRelations = ({ selection: target, snapshot }: RendererProps): JSX.Element => {
  const query = useQuery(knowledgeGraphQueryOptions());
  const nav = useNavigationState(snapshot);
  const project = snapshot.projects.find(
    (entry) => target.objectType === "project" && entry.id === target.objectId,
  );
  const graph = query.data ?? NO_GRAPH;
  const map = useMemo(() => projectResearchMap(graph, project?.path), [graph, project?.path]);
  const scoped = useMemo(() => {
    const { nodes } = projectKnowledgeMap(graph, project?.path);
    const ids = new Set(nodes.map((node) => node.relPath));
    return {
      nodes: graph.nodes.filter((node) => ids.has(node.relPath)),
      edges: graph.edges.filter(
        (edge) => ids.has(edge.source) && (edge.kind !== "document" || ids.has(edge.target)),
      ),
    };
  }, [graph, project?.path]);
  const openPage = (id: string): void =>
    nav.setSelection({ objectType: "knowledge", objectId: id });

  if (query.isPending)
    return <WorkbenchOperationState kind="loading" title="Loading the knowledge map" />;
  if (query.isError)
    return (
      <ErrorBar
        sentence="Could not load the knowledge map."
        detail={apiErrorMessage(query.error, "Graph request failed")}
      />
    );
  if (map.nodes.length === 0)
    return (
      <EmptyState
        title="No documents in the knowledge map"
        action={<Button onClick={() => openPage("")}>Open knowledge</Button>}
      />
    );
  return (
    <MapView
      key={project?.id}
      map={map}
      graph={graph}
      scoped={scoped}
      snapshot={snapshot}
      focus={target.objectType === "project" ? target.focus : undefined}
      onOpenPage={openPage}
    />
  );
};
