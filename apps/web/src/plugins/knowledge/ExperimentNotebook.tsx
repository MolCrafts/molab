import { Button, Tooltip } from "@fluentui/react-components";
import { ArrowDownloadRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { knowledgeApi } from "@/api";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import type { RunSummary, Selection } from "@/app/types";
import { usePrompt } from "@/components/PromptDialog";
import { DocumentTable } from "./DocumentTable";
import { NewDocument } from "./NewDocument";
import { isTexDocument } from "./texDocument";
import { useKnowledgeDocs } from "./useKnowledgeDocs";

/** Experiment · Knowledge: the documents the experiment hosts (manuscripts excepted). */
export const ExperimentNotebook = ({
  hostPath,
  runs,
  onOpen,
}: {
  hostPath: string;
  runs: RunSummary[];
  onOpen: (selection: Selection) => void;
}): JSX.Element => {
  const { notes, loading, error, createDoc, renameDoc } = useKnowledgeDocs();
  const docs = notes.filter(
    (note) => (note.hostPath ?? "") === hostPath && !isTexDocument(note.relPath),
  );
  const { prompt, dialog } = usePrompt();
  const open = (relPath: string): void => onOpen({ objectType: "knowledge", objectId: relPath });
  const rename = async (doc: NoteSummary): Promise<void> => {
    const name = await prompt({
      title: "Rename document",
      label: "New name",
      defaultValue: doc.name,
      confirmLabel: "Rename",
    });
    if (name && name !== doc.name) await renameDoc(doc.relPath, name);
  };
  return (
    <>
      <DocumentTable
        docs={docs}
        loading={loading}
        error={error}
        empty="No documents on this experiment"
        onOpen={open}
        rowActions={() => [{ id: "rename", label: "Rename…", onSelect: (doc) => void rename(doc) }]}
        end={
          <>
            <Tooltip content="Download documents" relationship="label">
              <Button
                as="a"
                size="small"
                appearance="subtle"
                href={knowledgeApi.notebookExportUrl(hostPath)}
                icon={<ArrowDownloadRegular />}
              />
            </Tooltip>
            <NewDocument hostPath={hostPath} runs={runs} createDoc={createDoc} onCreated={open} />
          </>
        }
      />
      {dialog}
    </>
  );
};
