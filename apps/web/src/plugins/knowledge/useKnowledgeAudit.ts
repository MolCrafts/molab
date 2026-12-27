import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import type { KnowledgeGraphResponse } from "@/api/generated/models/KnowledgeGraphResponse";
import { auditKnowledge } from "./knowledge-audit";
import { knowledgeNoteQueryOptions } from "./queries";

/** The evidence check of *graph*. It reads the hypotheses and every document that
 * cites a workspace entity, so nothing is requested until it is asked for. */
export const useKnowledgeAudit = (graph: KnowledgeGraphResponse, enabled: boolean) => {
  const documents = useMemo(() => {
    const citing = new Set(
      graph.edges.filter((edge) => edge.kind === "ref").map((edge) => edge.source),
    );
    return graph.nodes.filter((node) => node.cls === "Hypothesis" || citing.has(node.relPath));
  }, [graph]);
  const details = useQueries({
    queries: documents.map((node) => ({ ...knowledgeNoteQueryOptions(node.relPath), enabled })),
  });
  const read = documents.flatMap((node, index) => {
    const note = details[index]?.data;
    return note ? [{ path: node.relPath, note }] : [];
  });
  return {
    result: auditKnowledge(graph, {
      fields: Object.fromEntries(read.map(({ path, note }) => [path, note.fields])),
      cardsByPath: Object.fromEntries(read.map(({ path, note }) => [path, note.cards ?? []])),
    }),
    loading: details.some((detail) => detail.isFetching),
    errors: documents.flatMap((node, index) => {
      const error = details[index]?.error;
      return error ? [{ path: node.relPath, error: String(error) }] : [];
    }),
    retry: () => {
      for (const detail of details) if (detail.isError) void detail.refetch();
    },
  };
};
