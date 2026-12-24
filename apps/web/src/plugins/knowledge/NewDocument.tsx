import { Button } from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import type { RendererSnapshot } from "@/app/types";
import { CreateDocDialog, type CreateDocInput } from "./CreateDocDialog";
import { runsForHost } from "./docTemplates";

/** New document on one host: the toolbar button with its dialog. */
export const NewDocument = ({
  hostPath,
  runs,
  createDoc,
  writeDeniedReason = null,
  onCreated,
}: {
  hostPath: string;
  runs: RendererSnapshot["runs"];
  /** Write the document; resolves to its path. */
  createDoc: (name: string, hostPath: string, input: CreateDocInput) => Promise<string>;
  /** Why the user may not write here, when they may not. */
  writeDeniedReason?: string | null;
  onCreated: (relPath: string) => void;
}): JSX.Element => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (input: CreateDocInput): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const relPath = await createDoc(input.name, hostPath, input);
      setOpen(false);
      onCreated(relPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create document.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        size="small"
        icon={<AddRegular />}
        disabled={Boolean(writeDeniedReason)}
        title={writeDeniedReason ?? undefined}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        New document
      </Button>
      <CreateDocDialog
        open={open}
        runs={runsForHost([...runs], hostPath)}
        busy={busy}
        error={error}
        onOpenChange={setOpen}
        onSubmit={submit}
      />
    </>
  );
};
