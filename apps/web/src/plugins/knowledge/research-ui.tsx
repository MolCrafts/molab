import { Badge, Button, Link, mergeClasses, Tooltip } from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
/** Research map UI primitives and floating panels. */
import { type ReactNode, useMemo, useState } from "react";
import type { EntityCard } from "@/api/generated/models/EntityCard";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { usePreview } from "@/app/preview/PreviewContext";
import type { RendererSnapshot } from "@/app/types";
import { buildMolabRefIndex } from "@/lib/entity-linkify";
import { ui } from "@/lib/ui-tokens";
import { resolveDocRef } from "./doc/RefChip";
import { KnowledgeEvidence } from "./KnowledgeEvidence";
import { KnowledgeHistory } from "./KnowledgeHistory";
import { KnowledgeRelationEditor } from "./KnowledgeRelationEditor";
import { knowledgeChangeImpact } from "./knowledge-audit";
import type { knowledgeLineage } from "./knowledge-map";
import { isAboveServed } from "./knowledgeDocTree";
import { useKnowledgeNoteQuery } from "./queries";
import type { MapNode, ResearchMap } from "./research-map";
import { useResearchStyles } from "./researchStyles";
import { useHostExpansion, useRefExpansion } from "./useKnowledgeEntities";

const reasoningLabels: Record<string, Record<string, string>> = {
  Hypothesis: {
    open: "Being tested",
    supported: "Supported",
    refuted: "Refuted",
    unsettled: "Unsettled",
  },
};
type Tone = "blue" | "green" | "red" | "muted";
const reasoningTones: Record<string, Record<string, Tone>> = {
  Hypothesis: { open: "blue", supported: "green", refuted: "red", unsettled: "muted" },
};
export const reasoningLabel = (node: MapNode) =>
  reasoningLabels[node.cls]?.[node.state ?? ""] ?? node.state;
export const reasoningTone = (node: MapNode) =>
  reasoningTones[node.cls]?.[node.state ?? ""] ?? "muted";
const Head = ({
  tag,
  tone,
  title,
  onClose,
}: {
  tag: string;
  tone: string;
  title: string;
  onClose: () => void;
}) => {
  const mapStyles = useResearchStyles();
  return (
    <>
      <div className={mapStyles.row}>
        <Badge
          appearance="tint"
          color={
            tone === "red"
              ? "danger"
              : tone === "green"
                ? "success"
                : tone === "blue"
                  ? "brand"
                  : "informative"
          }
        >
          {tag}
        </Badge>
        <span className={mapStyles.grow} />
        <Tooltip content="Close details" relationship="label">
          <Button
            type="button"
            appearance="subtle"
            aria-label="Close details"
            onClick={onClose}
            icon={<DismissRegular />}
          />
        </Tooltip>
      </div>
      <h2 className={mapStyles.serif}>{title}</h2>
    </>
  );
};
const Section = ({ title, children }: { title: string; children: ReactNode }) => {
  const mapStyles = useResearchStyles();
  return (
    <div className={mapStyles.section}>
      <h3 className={mapStyles.eyebrow}>{title}</h3>
      {children}
    </div>
  );
};

export const roleLabels: Record<string, string> = {
  derived_from: "Derived from",
  supports: "Supports",
  contradicts: "Contradicts",
  cites: "Cites",
  references: "Refers to",
};
const backLabels: Record<string, string> = {
  derived_from: "Source of",
  supports: "Supported by",
  contradicts: "Contradicted by",
  cites: "Cited by",
  references: "Referred to by",
};

/** The arrows at one document: what it refers to and what refers to it, each with the role the link declares. */
function Links({
  node,
  map,
  onOpen,
  onOpenOutside,
  snapshot,
  cards,
}: {
  node: MapNode;
  map: ResearchMap;
  onOpen: (id: string) => void;
  onOpenOutside: (id: string) => void;
  snapshot: RendererSnapshot;
  cards: readonly EntityCard[];
}) {
  const mapStyles = useResearchStyles();

  const preview = usePreview();
  const [allSources, setAllSources] = useState(false);
  const [evidence, setEvidence] = useState<EntityCard | null>(null);
  const projectId =
    snapshot.projects.find((project) =>
      map.nodes.some((item) => item.id.startsWith(`${project.path}/`)),
    )?.id ?? "";
  const refIndex = useMemo(() => buildMolabRefIndex(snapshot), [snapshot]);
  const title = (id: string) => map.nodes.find((entry) => entry.id === id)?.title ?? id;
  const refersTo = map.edges.filter((edge) => edge.from === node.id);
  const referredBy = map.edges.filter((edge) => edge.to === node.id);
  return (
    <>
      {refersTo.length > 0 && (
        <Section title={`Refers to · ${refersTo.length}`}>
          {refersTo.map((edge) => (
            <div className={mapStyles.kv} key={`${edge.to}:${edge.role}`}>
              <span>{roleLabels[edge.role] ?? edge.role}</span>
              <Link as="button" onClick={() => onOpen(edge.to)}>
                {title(edge.to)} ›
              </Link>
            </div>
          ))}
        </Section>
      )}
      {referredBy.length > 0 && (
        <Section title={`Referred to by · ${referredBy.length}`}>
          {referredBy.map((edge) => (
            <div className={mapStyles.kv} key={`${edge.from}:${edge.role}`}>
              <span>{backLabels[edge.role] ?? edge.role}</span>
              <Link as="button" onClick={() => onOpen(edge.from)}>
                {title(edge.from)} ›
              </Link>
            </div>
          ))}
        </Section>
      )}
      {node.refs.length > 0 && (
        <Section title={`Workspace and outside · ${node.refs.length}`}>
          {(allSources ? node.refs : node.refs.slice(0, ui.list.collapsed)).map((ref) => {
            const card = cards.find((card) => card.ref === ref.target);
            const hit = ref.kind === "ref" ? resolveDocRef(ref.target, refIndex, snapshot) : null;
            return (
              <div className={mapStyles.kv} key={`${ref.target}:${ref.role}`}>
                <span>{roleLabels[ref.role] ?? ref.role}</span>
                {ref.kind === "document" ? (
                  <Link as="button" onClick={() => onOpenOutside(ref.target)}>
                    {ref.target} ↗
                  </Link>
                ) : ref.kind === "external" && /^https?:\/\//.test(ref.target) ? (
                  <a className={mapStyles.link} href={ref.target} target="_blank" rel="noreferrer">
                    {ref.target} ↗
                  </a>
                ) : card && ["asset", "run"].includes(card.kind) && !card.missing ? (
                  <Link as="button" onClick={() => setEvidence(card)}>
                    {card.title} ›
                  </Link>
                ) : hit?.target ? (
                  <Link
                    as="button"
                    onClick={() => {
                      const target = hit.target;
                      if (target) preview.open(target);
                    }}
                  >
                    {hit.resolved.label} ↗
                  </Link>
                ) : (
                  <span
                    className={mergeClasses(
                      mapStyles.path,
                      ref.kind === "missing" ? mapStyles.amber : "",
                    )}
                  >
                    {ref.target}
                    {ref.kind === "missing" ? " · Missing document" : ""}
                  </span>
                )}
              </div>
            );
          })}
          {node.refs.length > ui.list.collapsed && (
            <Button
              type="button"
              appearance="transparent"
              aria-expanded={allSources}
              onClick={() => setAllSources((value) => !value)}
            >
              {allSources ? "Show fewer sources" : `Show all ${node.refs.length} sources`}
            </Button>
          )}
        </Section>
      )}
      {refersTo.length + referredBy.length + node.refs.length === 0 && (
        <p className={mapStyles.muted}>
          This document refers to nothing, and nothing on the map refers to it.
        </p>
      )}
      {evidence && (
        <KnowledgeEvidence
          key={evidence.ref ?? evidence.id}
          card={evidence}
          projectId={
            snapshot.assets.find((asset) => asset.id === evidence.id)?.projectId ?? projectId
          }
          snapshot={snapshot}
          onClose={() => setEvidence(null)}
        />
      )}
    </>
  );
}

/** A preview of one knowledge document: what its fields say, the references it makes and receives, and its text. */
export function DocumentPanel({
  node,
  map,
  graph,
  snapshot,
  lineage,
  onOpenOutside,
  onOpen,
  onOpenPage,
  onFocus,
  onHide,
  canHide,
  onClose,
}: {
  node: MapNode;
  map: ResearchMap;
  graph: KnowledgeGraphResponse;
  snapshot: RendererSnapshot;
  lineage: ReturnType<typeof knowledgeLineage>;
  onOpenOutside: (id: string) => void;
  onOpen: (id: string) => void;
  onOpenPage: () => void;
  onFocus: () => void;
  onHide: () => void;
  canHide: boolean;
  onClose: () => void;
}) {
  const mapStyles = useResearchStyles();

  const query = useKnowledgeNoteQuery(node.id);
  const body = query.data?.narrative ?? null;
  const error = query.error instanceof Error ? query.error.message : "";
  useHostExpansion([graph.nodes.find((doc) => doc.relPath === node.id)?.hostPath ?? ""], snapshot);
  useRefExpansion(
    `${body ?? ""}\n${(query.data?.cards ?? []).map((card) => card.ref ?? "").join("\n")}`,
    snapshot,
  );
  const impact = useMemo(() => knowledgeChangeImpact(graph, node.id), [graph, node.id]);
  return (
    <section
      className={mergeClasses(mapStyles.card, mapStyles.panel, mapStyles.panelWide)}
      aria-label={node.cls}
    >
      <Head
        tag={node.cls}
        tone={node.state ? reasoningTone(node) : "ink"}
        title={node.title}
        onClose={onClose}
      />
      <p className={mapStyles.path}>{node.id}</p>
      <div className={mergeClasses(mapStyles.row, mapStyles.wrap)}>
        <Button onClick={onOpenPage}>Open page ↗</Button>
        <Button onClick={onFocus}>Focus here</Button>
        <Button
          onClick={onHide}
          disabled={!canHide}
          title={canHide ? "Hide from this view" : "The focus anchor stays visible"}
        >
          Hide node
        </Button>
      </div>
      {node.state && <p className={mapStyles[reasoningTone(node)]}>{reasoningLabel(node)}</p>}
      {[
        { title: "Origins", entries: lineage.ancestors },
        { title: "Used by", entries: lineage.descendants },
      ].map(
        ({ title, entries }) =>
          entries.length > 0 && (
            <Section key={title} title={`${title} · ${entries.length}`}>
              {entries.map((entry) => (
                <div className={mapStyles.kv} key={entry.id}>
                  <span
                    title={`Via ${graph.nodes.find((doc) => doc.relPath === entry.via)?.title || graph.nodes.find((doc) => doc.relPath === entry.via)?.name || entry.via}`}
                  >
                    {entry.depth} {entry.depth === 1 ? "step" : "steps"}
                  </span>
                  <Link
                    as="button"
                    onClick={() =>
                      map.nodes.some((doc) => doc.id === entry.id)
                        ? onOpen(entry.id)
                        : onOpenOutside(entry.id)
                    }
                  >
                    {graph.nodes.find((doc) => doc.relPath === entry.id)?.title ||
                      graph.nodes.find((doc) => doc.relPath === entry.id)?.name ||
                      entry.id}{" "}
                    ›
                  </Link>
                </div>
              ))}
            </Section>
          ),
      )}
      <Links
        node={node}
        map={map}
        snapshot={snapshot}
        cards={query.data?.cards ?? []}
        onOpen={onOpen}
        onOpenOutside={onOpenOutside}
      />
      <details className={mapStyles.section}>
        <summary className={mapStyles.link}>Change impact · {impact.length}</summary>
        <p className={mapStyles.hint}>
          Review these dependants and claims if this document changes. This does not mark
          conclusions as invalid.
        </p>
        {impact.map((entry) => (
          <div className={mapStyles.kv} key={entry.id}>
            <span>
              {entry.reasons.join(" / ")} · {entry.depth} {entry.depth === 1 ? "step" : "steps"}
            </span>
            <Link
              as="button"
              onClick={() =>
                map.nodes.some((item) => item.id === entry.id)
                  ? onOpen(entry.id)
                  : onOpenOutside(entry.id)
              }
            >
              {entry.title} ›
            </Link>
          </div>
        ))}
        {impact.length === 0 && (
          <p className={mapStyles.muted}>
            No downstream dependants in the current knowledge graph.
          </p>
        )}
      </details>
      {!node.id.endsWith(".tex") && !isAboveServed(node.id) && (
        <KnowledgeRelationEditor key={node.id} path={node.id} />
      )}
      <KnowledgeHistory key={`history:${node.id}`} path={node.id} snapshot={snapshot} />
      {error ? (
        <ErrorBar sentence="Could not load the document." detail={error} />
      ) : body === null ? (
        <p className={mapStyles.muted}>Loading the document…</p>
      ) : (
        <pre className={mapStyles.doc}>{body}</pre>
      )}
    </section>
  );
}
