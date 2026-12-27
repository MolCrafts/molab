/** What a run view shows in place of its work: reading, nothing there, or why it failed. */

import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import type { JSX } from "react";
import { WorkbenchOperationState } from "@/components/workbench/WorkbenchOperationState";

export type RunViewStateSpec =
  | { kind: "loading" }
  | { kind: "empty"; title: string; detail?: string }
  | { kind: "error"; sentence: string; detail: string; onRetry?: () => void };

const useStyles = makeStyles({
  error: {
    display: "grid",
    justifyItems: "start",
    rowGap: tokens.spacingVerticalM,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
  },
});

export const RunViewState = ({ state }: { state: RunViewStateSpec }): JSX.Element => {
  const styles = useStyles();
  if (state.kind === "loading")
    return <WorkbenchOperationState kind="loading" title="Loading output" />;
  if (state.kind === "empty")
    return <WorkbenchOperationState kind="empty" title={state.title} detail={state.detail} />;
  return (
    <div className={styles.error}>
      <ErrorBar sentence={state.sentence} detail={state.detail} />
      {state.onRetry ? (
        <Button size="small" onClick={state.onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
};
