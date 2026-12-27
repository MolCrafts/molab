import type { JSX } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import type { RendererSnapshot } from "@/app/types";
import type { CreateDocInput } from "@/plugins/knowledge/CreateDocDialog";
import { DocumentTable } from "@/plugins/knowledge/DocumentTable";
import { hostLabel } from "@/plugins/knowledge/hostLabel";
import { NewDocument } from "@/plugins/knowledge/NewDocument";

export interface ProjectKnowledgeProps {
  /** The project's own directory, as the server reported it. */
  hostPath: string;
  /** The documents of the project (see `projectDocsOf`). */
  docs: readonly NoteSummary[];
  loading: boolean;
  error: string | null;
  snapshot: Pick<RendererSnapshot, "projects" | "experiments" | "runs">;
  /** Write a document on the project; resolves to its path. */
  createDoc: (name: string, hostPath: string, input: CreateDocInput) => Promise<string>;
  /** Why the user may not write here, when they may not. */
  writeDeniedReason?: string | null;
  onOpenDoc: (relPath: string) => void;
}

/** Project · Knowledge: the documents of the project, its experiments and its runs. */
export const ProjectKnowledge = ({
  hostPath,
  docs,
  loading,
  error,
  snapshot,
  createDoc,
  writeDeniedReason,
  onOpenDoc,
}: ProjectKnowledgeProps): JSX.Element => {
  /** The place under this project; the project itself goes without saying. */
  const where = (doc: NoteSummary): string => {
    const host = doc.hostPath ?? "";
    if (host === hostPath) return "";
    const experiment = snapshot.experiments.find((row) => row.path === host);
    return experiment?.name ?? hostLabel(snapshot, host);
  };
  return (
    <DocumentTable
      docs={docs}
      loading={loading}
      error={error}
      where={where}
      empty="No documents in this project"
      onOpen={onOpenDoc}
      end={
        <NewDocument
          hostPath={hostPath}
          runs={snapshot.runs}
          createDoc={createDoc}
          writeDeniedReason={writeDeniedReason}
          onCreated={onOpenDoc}
        />
      }
    />
  );
};
