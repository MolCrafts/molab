/**
 * The Knowledge editor with nothing open (Figma "Knowledge" 208:2921): what
 * to do next, not a blank pane. Open Goal opens the project Goal (the
 * document that says what the work must deliver); New document creates one
 * beside it, or at the workspace when there is no Goal.
 */
import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { type JSX, useState } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import type { RendererSnapshot } from "@/app/types";
import { ui } from "@/lib/ui-tokens";
import { CreateDocDialog, type CreateDocInput } from "./CreateDocDialog";
import { runsForHost } from "./docTemplates";
import { useKnowledgeDocs } from "./useKnowledgeDocs";

const useStyles = makeStyles({
  page: {
    display: "grid",
    alignContent: "start",
    gap: tokens.spacingVerticalM,
    maxWidth: ui.measure.text,
    paddingBlockStart: ui.column.readout,
    paddingInline: ui.column.value,
  },
  title: {
    margin: 0,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  body: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  actions: { display: "flex", gap: tokens.spacingHorizontalS },
});

/** The Goal to open first: a project's, else any. */
export const goalOf = (notes: readonly NoteSummary[]): NoteSummary | null =>
  notes.find((note) => note.cls === "Goal" && (note.hostPath ?? "").startsWith("projects/")) ??
  notes.find((note) => note.cls === "Goal") ??
  null;

export const NoDocumentOpen = ({
  notes,
  snapshot,
  onOpen,
}: {
  notes: readonly NoteSummary[];
  snapshot: Pick<RendererSnapshot, "runs">;
  onOpen: (relPath: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const goal = goalOf(notes);
  const { createDoc } = useKnowledgeDocs();
  const host = goal?.hostPath ?? "";
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (input: CreateDocInput): Promise<void> => {
    setBusy(true);
    try {
      const relPath = await createDoc(input.name, host, input);
      setCreating(false);
      onOpen(relPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create document.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={styles.page} aria-labelledby="no-document-open">
      <h2 id="no-document-open" className={styles.title}>
        No document open
      </h2>
      <p className={styles.body}>
        {goal
          ? "Pick a document on the left. The project Goal says what this work must deliver and how it is checked; start there."
          : "Pick a document on the left, or write the first one."}
      </p>
      <div className={styles.actions}>
        {goal ? (
          <Button appearance="primary" onClick={() => onOpen(goal.relPath)}>
            Open Goal
          </Button>
        ) : null}
        <Button
          appearance={goal ? "secondary" : "primary"}
          onClick={() => {
            setError(null);
            setCreating(true);
          }}
        >
          New document
        </Button>
      </div>
      <CreateDocDialog
        open={creating}
        runs={runsForHost(snapshot.runs, host)}
        error={error}
        busy={busy}
        onOpenChange={setCreating}
        onSubmit={submit}
      />
    </section>
  );
};
