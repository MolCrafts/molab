import { Button, makeStyles, shorthands, Tooltip, tokens } from "@fluentui/react-components";
import {
  AddRegular,
  ArrowClockwiseRegular,
  ArrowDownloadRegular,
  EditRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useState } from "react";
import { knowledgeApi } from "@/api";
import { EmptyState } from "@/app/components/entity";
import type { RunSummary, Selection } from "@/app/types";
import { usePrompt } from "@/components/PromptDialog";
import { ui } from "@/lib/ui-tokens";

import { CreateDocDialog, type CreateDocInput } from "./CreateDocDialog";
import { runsForHost } from "./docTemplates";
import { isTexDocument } from "./texDocument";
import { useKnowledgeDocs } from "./useKnowledgeDocs";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalL,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorStatusDangerForeground1,
  },
  experimentNotebookCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  icon: {
    height: ui.row.compact,
    width: ui.row.compact,
  },
  ul: {
    "& > :not(:last-child)": {
      borderBottomStyle: "solid",
      borderTopStyle: "solid",
      borderTopWidth: ui.marker.hairline,
      borderBottomWidth: ui.marker.hairline,
      ...shorthands.borderColor(tokens.colorNeutralStroke2),
    },
    borderBlockStyle: "solid",
    borderBlockWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  li: {
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalM,
  },
  button: {
    minWidth: "0",
    flex: "1",
    textAlign: "left",
  },
  label: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  experimentNotebookCaption2: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground2,
  },
  experimentNotebookCaption3: {
    marginTop: tokens.spacingVerticalXS,
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

/** The documents a level hosts (manuscripts excepted): the Knowledge tab's list and count. */
export const useHostDocs = (hostPath: string) => {
  const knowledge = useKnowledgeDocs();
  const docs = knowledge.notes.filter(
    (note) => (note.hostPath ?? "") === hostPath && !isTexDocument(note.relPath),
  );
  return { ...knowledge, docs };
};

/** Experiment · Knowledge: the experiment's documents, and a new one. */
export const ExperimentNotebook = ({
  hostPath,
  runs,
  onOpen,
}: {
  hostPath: string;
  runs: RunSummary[];
  onOpen: (selection: Selection) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { docs, loading, error, reload, createDoc, renameDoc } = useHostDocs(hostPath);
  const { prompt, dialog } = usePrompt();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const hostRuns = runsForHost(runs, hostPath);

  const submit = async (input: CreateDocInput): Promise<void> => {
    setBusy(true);
    setCreateError(null);
    try {
      const relPath = await createDoc(input.name, hostPath, input);
      setOpen(false);
      onOpen({ objectType: "knowledge", objectId: relPath });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create document.");
    } finally {
      setBusy(false);
    }
  };

  const rename = async (path: string, current: string): Promise<void> => {
    const name = await prompt({
      title: "Rename document",
      label: "New name",
      defaultValue: current,
      confirmLabel: "Rename",
    });
    if (!name || name === current) return;
    await renameDoc(path, name);
  };

  const newDocument = (
    <Button
      icon={<AddRegular aria-hidden />}
      type="button"
      onClick={() => setOpen(true)}
      appearance="primary"
      size="small"
    >
      New document
    </Button>
  );
  return (
    <div className={layoutStyles.column}>
      <div className={layoutStyles.row}>
        {docs.length > 0 && newDocument}
        <Tooltip content="Refresh documents" relationship="label">
          <Button
            aria-label="Refresh documents"
            appearance="subtle"
            size="small"
            icon={<ArrowClockwiseRegular />}
            onClick={reload}
          />
        </Tooltip>
        <Tooltip content="Download documents" relationship="label">
          <Button
            appearance="subtle"
            size="small"
            as="a"
            href={knowledgeApi.notebookExportUrl(hostPath)}
            aria-label="Download documents"
            icon={<ArrowDownloadRegular aria-hidden />}
          />
        </Tooltip>
      </div>
      {error ? (
        <ErrorBar sentence="Could not load the documents." detail={error} />
      ) : loading && docs.length === 0 ? (
        <p className={layoutStyles.experimentNotebookCaption}>Loading documents…</p>
      ) : docs.length === 0 ? (
        <EmptyState action={newDocument} title="No documents on this experiment" />
      ) : (
        <ul className={layoutStyles.ul}>
          {docs.map((doc) => (
            <li key={doc.relPath} className={layoutStyles.li}>
              <Button
                appearance="transparent"
                type="button"
                className={layoutStyles.button}
                onClick={() => onOpen({ objectType: "knowledge", objectId: doc.relPath })}
              >
                <span className={layoutStyles.label}>{doc.name}</span>
                <span className={layoutStyles.experimentNotebookCaption2}>{doc.cls}</span>
                {doc.excerpt && (
                  <span className={layoutStyles.experimentNotebookCaption3}>{doc.excerpt}</span>
                )}
              </Button>
              <Button
                icon={<EditRegular aria-hidden />}
                type="button"
                onClick={() => void rename(doc.relPath, doc.name)}
                appearance="subtle"
                size="small"
              >
                Rename
              </Button>
            </li>
          ))}
        </ul>
      )}
      <CreateDocDialog
        open={open}
        runs={hostRuns}
        busy={busy}
        error={createError}
        onOpenChange={setOpen}
        onSubmit={submit}
      />
      {dialog}
    </div>
  );
};
