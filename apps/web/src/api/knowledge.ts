import type { DocCreateRequest } from "@/api/generated/models/DocCreateRequest";
import type { DocFieldsUpdate } from "@/api/generated/models/DocFieldsUpdate";
import type { DocRelationUpdate as ApiDocRelationUpdate } from "@/api/generated/models/DocRelationUpdate";
import { EmbedRequest } from "@/api/generated/models/EmbedRequest";
import type { EntityCard } from "@/api/generated/models/EntityCard";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { KnowledgeService } from "@/api/generated/services/KnowledgeService";
import { mountPath } from "@/lib/mount";

export type { EntityCard } from "@/api/generated/models/EntityCard";

export type EmbedTargetKind = "run" | "experiment" | "asset" | "reference";
/** An edge role, as the server's vocabulary spells it (generated from its OpenAPI). */
export type EmbedRole = NonNullable<EmbedRequest["role"]>;

export interface DocRelation {
  id: number;
  target: string;
  role: EmbedRole;
  label: string;
  kind: "document" | "ref" | "external" | "missing";
}

export interface DocRelations {
  relPath: string;
  digest: string;
  relations: DocRelation[];
}

export type DocRelationUpdate = { ifMatch: string } & (
  | { action: "add"; target: string; role: EmbedRole; text?: string }
  | { action: "replace"; id: number; role: EmbedRole }
  | { action: "remove"; id: number }
);

const EMBED_TARGET_KIND: Record<EmbedTargetKind, EmbedRequest.target_kind> = {
  run: EmbedRequest.target_kind.RUN,
  experiment: EmbedRequest.target_kind.EXPERIMENT,
  asset: EmbedRequest.target_kind.ASSET,
  reference: EmbedRequest.target_kind.REFERENCE,
};

export const knowledgeApi = {
  getDocRelations: (path: string) => KnowledgeService.getDocRelations(path),
  updateDocRelation: (path: string, body: DocRelationUpdate) =>
    KnowledgeService.updateDocRelation(path, body as ApiDocRelationUpdate),
  listKnowledge: (options: { tag?: string | null; status?: string | null } = {}) =>
    KnowledgeService.listKnowledge(options.tag ?? undefined, options.status ?? undefined),
  /** One document; with *version*, that git version in the same shape. */
  getNote: (path: string, version: number | null = null) => KnowledgeService.getNote(path, version),
  searchKnowledge: (
    q: string,
    options: { cls?: `${DocCreateRequest.cls}` | null; tag?: string | null } = {},
  ) => KnowledgeService.searchKnowledge(q, options.cls ?? undefined, options.tag ?? undefined),
  getNoteCards: async (path: string): Promise<EntityCard[]> => {
    const detail = await KnowledgeService.getNote(path);
    return detail.cards ?? [];
  },
  embedEntity: (
    path: string,
    request: {
      targetKind: EmbedTargetKind;
      target: string;
      role?: EmbedRole | null;
      text?: string | null;
    },
  ) =>
    KnowledgeService.embedDoc(path, {
      target_kind: EMBED_TARGET_KIND[request.targetKind],
      target: request.target,
      role: request.role ?? null,
      text: request.text ?? null,
    }),
  editDoc: (path: string, body: string) => KnowledgeService.editDoc(path, { body }),
  updateDocMeta: (path: string, patch: { tags?: string[] }) =>
    KnowledgeService.updateDocMeta(path, patch),
  getDocFields: (path: string) => KnowledgeService.getDocFields(path),
  replaceDocFields: (path: string, update: DocFieldsUpdate) =>
    KnowledgeService.replaceDocFields(path, update),
  createDoc: (
    name: string,
    options: {
      hostPath?: string | null;
      format?: "md" | "html" | "tex";
      body?: string;
      cls?: DocCreateRequest.cls;
      /** Entity refs, URLs or DOIs, workspace files; a sourced class given none names its host. */
      sources?: string[];
      fields?: Record<string, unknown>;
    } = {},
  ): Promise<NoteSummary> =>
    KnowledgeService.createDoc({
      name,
      hostPath: options.hostPath ?? null,
      ...(options.format ? { format: options.format } : {}),
      body: options.body ?? "",
      cls: options.cls,
      sources: options.sources,
      fields: options.fields,
    }),
  uploadDocMedia: async (path: string, file: File): Promise<string> => {
    const body = new FormData();
    body.append("file", file);
    const response = await fetch(
      `${mountPath}/api/knowledge/doc/media?path=${encodeURIComponent(path)}`,
      {
        method: "POST",
        body,
        credentials: "same-origin",
      },
    );
    if (!response.ok) {
      throw new Error((await response.text()) || response.statusText);
    }
    const payload = (await response.json()) as { path: string };
    return payload.path;
  },
  notebookExportUrl: (hostPath: string): string =>
    `${mountPath}/api/knowledge/export?hostPath=${encodeURIComponent(hostPath)}`,
  renameDoc: (path: string, name: string) => KnowledgeService.moveDoc(path, { name }),
  moveDoc: (path: string, hostPath: string) => KnowledgeService.moveDoc(path, { hostPath }),
  deleteDoc: async (path: string): Promise<void> => {
    await KnowledgeService.deleteDoc(path);
  },
  getBacklinks: (path: string) => KnowledgeService.getBacklinks(path),
  /** A Manuscript's BibTeX, written by molab from the Literature it cites. */
  docBibliography: async (path: string): Promise<string> =>
    String(await KnowledgeService.getDocBibliography(path)),
  docExportUrl: (path: string): string =>
    `${mountPath}/api/knowledge/doc/export?path=${encodeURIComponent(path)}`,
};
