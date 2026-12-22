import { ui } from "@/lib/ui-tokens";
/**
 * A project's Knowledge view: the documents hosted on the project, its
 * experiments and its runs, with where each one lives. New document writes one
 * on the project itself.
 */

import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useState } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { DataTable, type DataTableColumn, EmptyState } from "@/app/components/entity";
import type { RendererSnapshot } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { formatRelative } from "@/lib/format";
import { CreateDocDialog, type CreateDocInput } from "@/plugins/knowledge/CreateDocDialog";
import { runsForHost } from "@/plugins/knowledge/docTemplates";
import { hostLabel } from "@/plugins/knowledge/hostLabel";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  toolbar: {
    display: "flex",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalS,
  },
  name: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: tokens.colorNeutralForeground1,
  },
  quiet: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
});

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

export const ProjectKnowledge = ({
  hostPath,
  docs,
  loading,
  error,
  snapshot,
  createDoc,
  writeDeniedReason = null,
  onOpenDoc,
}: ProjectKnowledgeProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const submit = async (input: CreateDocInput): Promise<void> => {
    setBusy(true);
    setCreateError(null);
    try {
      const relPath = await createDoc(input.name, hostPath, input);
      setOpen(false);
      onOpenDoc(relPath);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create document.");
    } finally {
      setBusy(false);
    }
  };

  const quiet = (text: string): JSX.Element => (
    <span className={layoutStyles.quiet} title={text}>
      {text}
    </span>
  );

  const columns: DataTableColumn<NoteSummary>[] = [
    {
      key: "name",
      flexible: true,
      header: "Document",
      cell: (doc) => (
        <span className={layoutStyles.name} title={doc.title || doc.name}>
          {doc.title || doc.name}
        </span>
      ),
    },
    { key: "class", header: "Class", cell: (doc) => quiet(doc.cls) },
    {
      key: "where",
      header: "Where",
      cell: (doc) => quiet(hostLabel(snapshot, doc.hostPath ?? "")),
    },
    {
      key: "updated",
      header: "Updated",
      align: "right",
      cell: (doc) => quiet(formatRelative(doc.updatedAt ?? null)),
    },
  ];

  return (
    <div className={layoutStyles.column}>
      <div className={layoutStyles.toolbar}>
        <Button
          appearance="secondary"
          size="small"
          icon={<AddRegular />}
          disabled={Boolean(writeDeniedReason)}
          title={writeDeniedReason ?? undefined}
          onClick={() => setOpen(true)}
        >
          New document
        </Button>
      </div>
      {loading && docs.length === 0 ? (
        <WorkbenchOperationState
          kind="loading"
          title="Loading documents…"
          skeletonRows={ui.skeleton.compact}
        />
      ) : error ? (
        <ErrorBar sentence="Could not load knowledge documents." detail={error} />
      ) : (
        <DataTable
          columns={columns}
          data={[...docs]}
          getRowKey={(doc) => doc.relPath}
          getRowLabel={(doc) => `Document ${doc.title || doc.name}`}
          onRowActivate={(doc) => onOpenDoc(doc.relPath)}
          empty={<EmptyState title="No documents in this project" />}
        />
      )}
      <CreateDocDialog
        open={open}
        runs={runsForHost([...snapshot.runs], hostPath)}
        busy={busy}
        error={createError}
        onOpenChange={setOpen}
        onSubmit={submit}
      />
    </div>
  );
};
