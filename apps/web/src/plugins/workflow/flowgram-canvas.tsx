import { makeStyles, tokens } from "@fluentui/react-components";
import { type JSX, lazy, Suspense } from "react";
import type { FlowgramCanvasProps } from "./flowgram-canvas-impl";

const useLayoutStyles = makeStyles({
  loadingWorkflowCanvas: {
    height: "100%",
    width: "100%",
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

export type { CanvasTools, FlowgramCanvasProps, NodeReadout } from "./flowgram-canvas-impl";

const Impl = lazy(() =>
  import("./flowgram-canvas-impl").then((mod) => ({ default: mod.FlowgramCanvas })),
);

export const FlowgramCanvas = (props: FlowgramCanvasProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Suspense
      fallback={
        <div
          className={layoutStyles.loadingWorkflowCanvas}
          role="status"
          aria-label="Loading workflow canvas"
        />
      }
    >
      <Impl {...props} />
    </Suspense>
  );
};
