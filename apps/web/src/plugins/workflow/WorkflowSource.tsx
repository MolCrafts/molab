/**
 * The Workflow view's Source (Figma L06-4, L06-5, decision 4): the bound file
 * in the editor. A document workflow is its IR JSON, editable — the view saves
 * it like a graph edit; a code workflow is its `.py`, read only.
 */
import { useQuery } from "@tanstack/react-query";
import { type JSX, Suspense } from "react";
import { workspaceFileTextQueryOptions } from "@/app/state/entityQueries";
import { FailureMessage } from "@/components/FailureMessage";
import { WorkbenchOperationState } from "@/components/workbench";
import { MonacoEditor } from "@/plugins/editor";

const EDITOR_OPTIONS = {
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  lineNumbers: "on",
} as const;

export const DocumentSource = ({
  text,
  onChange,
  readOnly,
}: {
  text: string;
  onChange: (next: string) => void;
  readOnly: boolean;
}): JSX.Element => {
  return (
    <Suspense fallback={<WorkbenchOperationState kind="loading" title="Loading source editor…" />}>
      <MonacoEditor
        height="100%"
        language="json"
        value={text}
        onChange={(next) => onChange(next ?? "")}
        options={{ ...EDITOR_OPTIONS, readOnly }}
      />
    </Suspense>
  );
};

export const CodeSource = ({ path }: { path: string }): JSX.Element => {
  const query = useQuery({ ...workspaceFileTextQueryOptions(path), enabled: Boolean(path) });
  if (!path) {
    return (
      <WorkbenchOperationState
        kind="disabled"
        title="No source file"
        detail="This workflow records no file to show."
      />
    );
  }
  if (query.isPending) {
    return <WorkbenchOperationState kind="loading" title="Loading workflow source…" />;
  }
  if (query.isError) {
    return (
      <FailureMessage title="Could not load workflow source">
        {query.error instanceof Error ? query.error.message : path}
      </FailureMessage>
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
