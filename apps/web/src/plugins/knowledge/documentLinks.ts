/** What a document refers to and what refers to it, each with the role the link declares. */

import type { EntityCard } from "@/api/generated/models/EntityCard";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import type { NoteDetailResponse } from "@/api/generated/models/NoteDetailResponse";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { documentState } from "./documentState";

export interface DocumentLink {
  key: string;
  /** "Supports", "Cited by"; null for an entity the text only mentions. */
  role: string | null;
  title: string;
  /** The class of a document; "asset", "run", … for a workspace entity; "link" for a URL. */
  kind: string;
  state: string | null;
  /** A document's path, a `molab:` reference, or a URL. */
  target: string;
  missing: boolean;
}

export const ROLE_LABELS: Readonly<Record<string, string>> = {
  derived_from: "Derived from",
  supports: "Supports",
  contradicts: "Contradicts",
  cites: "Cites",
  references: "Refers to",
};
const BACK_LABELS: Readonly<Record<string, string>> = {
  derived_from: "Source of",
  supports: "Supported by",
  contradicts: "Contradicted by",
  cites: "Cited by",
  references: "Referred to by",
};

const cardFor = (cards: readonly EntityCard[], target: string): EntityCard | undefined =>
  cards.find((card) => card.ref === target || card.relPath === target);

/** The declared links in their order, then the entities the text mentions without a role. */
export const outgoingLinks = (
  note: Pick<NoteDetailResponse, "relations" | "cards">,
  notes: readonly NoteSummary[],
): DocumentLink[] => {
  const cards = note.cards ?? [];
  const byPath = new Map(notes.map((doc) => [doc.relPath, doc]));
  const declared = note.relations.map((relation): DocumentLink => {
    const doc = byPath.get(relation.target);
    const card = cardFor(cards, relation.target);
    return {
      key: `${relation.role}:${relation.target}`,
      role: ROLE_LABELS[relation.role] ?? relation.role,
      title: doc?.title || card?.title || relation.label || relation.target,
      kind: doc?.cls ?? card?.kind ?? (relation.kind === "external" ? "link" : relation.kind),
      state: doc ? documentState(doc) : null,
      target: relation.target,
      missing: relation.kind === "missing" || (card?.missing ?? false),
    };
  });
  const listed = new Set(declared.map((link) => link.target));
  const mentioned = cards.flatMap((card): DocumentLink[] => {
    const target = card.ref ?? card.relPath;
    if (!target || listed.has(target) || (card.relPath && listed.has(card.relPath))) return [];
    const doc = card.relPath ? byPath.get(card.relPath) : undefined;
    return [
      {
        key: `mention:${target}`,
        role: null,
        title: doc?.title || card.title,
        kind: card.kind,
        state: doc ? documentState(doc) : null,
        target,
        missing: card.missing ?? false,
      },
    ];
  });
  return [...declared, ...mentioned];
};

/** The documents whose links end at *path*. */
export const incomingLinks = (graph: KnowledgeGraphResponse, path: string): DocumentLink[] => {
  const byPath = new Map(graph.nodes.map((doc) => [doc.relPath, doc]));
  const seen = new Set<string>();
  return graph.edges.flatMap((edge): DocumentLink[] => {
    const doc = byPath.get(edge.source);
    const key = `${edge.role}:${edge.source}`;
    if (edge.kind !== "document" || edge.target !== path || edge.source === path) return [];
    if (!doc || seen.has(key)) return [];
    seen.add(key);
    return [
      {
        key,
        role: BACK_LABELS[edge.role] ?? edge.role,
        title: doc.title || doc.name,
        kind: doc.cls,
        state: documentState(doc),
        target: edge.source,
        missing: false,
      },
    ];
  });
};

/** The first paragraph of a document's text, without its title and comments. */
export const openingParagraph = (markdown: string): string =>
  markdown
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => block !== "" && !/^(#|```|~~~|\||[-*+] \[@|<|::)/.test(block)) ?? "";
