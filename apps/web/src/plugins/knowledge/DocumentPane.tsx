/** The selected document under the map: how it starts, what it links to, and what links to it. */

import { Button, Link, makeStyles, Tab, TabList, tokens } from "@fluentui/react-components";
import { EyeOffRegular, OpenRegular, TargetRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useMemo, useState } from "react";
import { apiErrorMessage } from "@/api/errors";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { DetailPane, IconAction, Muted, PaneSection } from "@/app/components/entity/view";
import type { RendererSnapshot } from "@/app/types";
import { ui } from "@/lib/ui-tokens";
import { DocumentLinkList } from "./DocumentLinkList";
import { incomingLinks, openingParagraph, outgoingLinks } from "./documentLinks";
import { StateCell } from "./documentState";
import { KnowledgeRelationEditor } from "./KnowledgeRelationEditor";
import { knowledgeChangeImpact } from "./knowledge-audit";
import { isAboveServed } from "./knowledgeDocTree";
import { useKnowledgeNoteQuery } from "./queries";
import type { MapNode } from "./research-map";
import { useHostExpansion, useRefExpansion } from "./useKnowledgeEntities";

const COLUMNS = "minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)";

const useStyles = makeStyles({
  excerpt: { margin: 0 },
  impact: { display: "grid", rowGap: tokens.spacingVerticalS, margin: 0, padding: 0 },
  impactRow: { display: "flex", columnGap: tokens.spacingHorizontalM, alignItems: "baseline" },
});

type Page = "links" | "impact" | "edit";

const Impact = ({
  graph,
  path,
  onOpen,
}: {
  graph: KnowledgeGraphResponse;
  path: string;
  onOpen: (path: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const impact = useMemo(() => knowledgeChangeImpact(graph, path), [graph, path]);
  return (
    <PaneSection title="Review these if this document changes">
      {impact.length === 0 && <Muted>Nothing depends on this document.</Muted>}
      <ul className={styles.impact}>
        {impact.map((entry) => (
          <li key={entry.id} className={styles.impactRow}>
            <Link as="button" onClick={() => onOpen(entry.id)}>
              {entry.title}
            </Link>
            <Muted>
              {entry.reasons.join(", ")}, {entry.depth} {entry.depth === 1 ? "step" : "steps"}
            </Muted>
          </li>
        ))}
      </ul>
    </PaneSection>
  );
};

export const DocumentPane = ({
  node,
  graph,
  snapshot,
  canHide,
  onOpen,
  onOpenPage,
  onFocus,
  onHide,
  onClose,
}: {
  node: MapNode;
  graph: KnowledgeGraphResponse;
  snapshot: RendererSnapshot;
  canHide: boolean;
  /** Another document: select it on the map, or open it when the map does not have it. */
  onOpen: (path: string) => void;
  onOpenPage: () => void;
  onFocus: () => void;
  onHide: () => void;
  onClose: () => void;
}): JSX.Element => {
  const styles = useStyles();
  const [page, setPage] = useState<Page>("links");
  const query = useKnowledgeNoteQuery(node.id);
  const note = query.data;
  useHostExpansion([graph.nodes.find((doc) => doc.relPath === node.id)?.hostPath ?? ""], snapshot);
  useRefExpansion((note?.cards ?? []).map((card) => card.ref ?? "").join("\n"), snapshot);
  const outgoing = useMemo(() => (note ? outgoingLinks(note, graph.nodes) : []), [note, graph]);
  const incoming = useMemo(() => incomingLinks(graph, node.id), [graph, node.id]);
  const editable = !node.id.endsWith(".tex") && !isAboveServed(node.id);
  return (
    <DetailPane
      title={node.title}
      aside={
        <>
          <Muted>{node.cls}</Muted>
          <StateCell state={node.state} />
          <TabList
            size="small"
            selectedValue={page}
            onTabSelect={(_, data) => setPage(data.value as Page)}
          >
            <Tab value="links">Links</Tab>
            <Tab value="impact">Impact</Tab>
            {editable && <Tab value="edit">Edit links</Tab>}
          </TabList>
        </>
      }
      actions={
        <>
          <Button size="small" appearance="subtle" icon={<OpenRegular />} onClick={onOpenPage}>
            Open
          </Button>
          <IconAction label="Focus on this document" icon={TargetRegular} onClick={onFocus} />
          <IconAction
            label="Hide from the map"
            icon={EyeOffRegular}
            disabled={!canHide}
            onClick={onHide}
          />
        </>
      }
      onClose={onClose}
      height={ui.bottomPane.short}
      columns={page === "links" ? COLUMNS : undefined}
    >
      {page === "impact" && <Impact graph={graph} path={node.id} onOpen={onOpen} />}
      {page === "edit" && <KnowledgeRelationEditor path={node.id} />}
      {page === "links" && (
        <>
          {query.error ? (
            <ErrorBar
              sentence="Could not load the document."
              detail={apiErrorMessage(query.error, "Document request failed")}
            />
          ) : (
            <p className={styles.excerpt}>
              {note ? openingParagraph(note.narrative) || node.excerpt : node.excerpt}
            </p>
          )}
          <PaneSection title="Linked">
            <DocumentLinkList links={outgoing} snapshot={snapshot} onOpenDocument={onOpen} />
            {note && outgoing.length === 0 && <Muted>Nothing</Muted>}
          </PaneSection>
          <PaneSection title="Linked from">
            <DocumentLinkList links={incoming} snapshot={snapshot} onOpenDocument={onOpen} />
            {incoming.length === 0 && <Muted>Nothing</Muted>}
          </PaneSection>
        </>
      )}
    </DetailPane>
  );
};
