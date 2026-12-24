/**
 * The Workflow view's Source, in the editor: the `.py` a code workflow was
 * written in when the workspace records its path, else the compiled workflow
 * as JSON. Only a document workflow's JSON is edited, and only by its host.
 */

import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, Suspense } from "react";
import { workspaceFileTextQueryOptions } from "@/app/state/entityQueries";
import { WorkbenchOperationState } from "@/components/workbench";
import { MonacoEditor } from "@/plugins/editor";

const EDITOR_OPTIONS = {
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  lineNumbers: "on",
} as const;

const DocumentSource = ({
  text,
  onChange,
}: {
  text: string;
  /** Absent: the text is only read. */
  onChange?: (next: string) => void;
}): JSX.Element => {
  return (
    <Suspense fallback={<WorkbenchOperationState kind="loading" title="Loading source editor…" />}>
      <MonacoEditor
        height="100%"
        language="json"
        value={text}
        // Loading a saved text flushes the editor; only typing is an edit.
        onChange={(next, event) => {
          if (!event.isFlush) onChange?.(next ?? "");
        }}
        options={{ ...EDITOR_OPTIONS, readOnly: !onChange }}
      />
    </Suspense>
  );
};

const CodeSource = ({ path }: { path: string }): JSX.Element => {
  const query = useQuery(workspaceFileTextQueryOptions(path));
  if (query.isPending) {
    return <WorkbenchOperationState kind="loading" title="Loading workflow source…" />;
  }
  if (query.isError) {
    return (
      <ErrorBar
        sentence="Could not load workflow source."
        detail={query.error instanceof Error ? query.error.message : path}
      />
    );
  }
  return (
    <Suspense fallback={<WorkbenchOperationState kind="loading" title="Loading source editor…" />}>
      <MonacoEditor
        height="100%"
        language="python"
        value={query.data}
        options={{ ...EDITOR_OPTIONS, readOnly: true }}
      />
    </Suspense>
  );
};

/** Pretty-printed when it is JSON; anything else is shown as it is. */
export const prettySource = (text: string): string => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

export const WorkflowSource = ({
  kind,
  file,
  text,
  onChange,
}: {
  kind?: string | null;
  /** What the experiment records as its workflow file; a display name is not a path. */
  file?: string | null;
  /** The compiled workflow as JSON. */
  text: string | null;
  onChange?: (next: string) => void;
}): JSX.Element => {
  if (kind === "code" && file?.endsWith(".py")) return <CodeSource path={file} />;
  if (!text) return <WorkbenchOperationState kind="empty" title="No source recorded" />;
  return <DocumentSource text={text} onChange={onChange} />;
};
