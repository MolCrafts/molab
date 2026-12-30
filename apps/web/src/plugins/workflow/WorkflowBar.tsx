/** The one toolbar of a workflow, in an experiment and in a run: what is shown, then the zoom. */

import { ToggleButton } from "@fluentui/react-components";
import type { JSX, ReactNode } from "react";
import { BarDivider, BarGroup, ViewBar } from "@/app/components/entity/view";
import { ZoomTools } from "@/app/components/entity/ZoomTools";
import type { CanvasTools } from "./flowgram-canvas";

export type WorkflowMode = "list" | "graph" | "source";

const MODES: readonly { value: WorkflowMode; label: string }[] = [
  { value: "graph", label: "Graph" },
  { value: "source", label: "Source" },
];
/** A phone reads the tasks as a list first. */
const PHONE_MODES: readonly { value: WorkflowMode; label: string }[] = [
  { value: "list", label: "Tasks" },
  { value: "graph", label: "Graph" },
];

export const WorkflowBar = ({
  mode,
  onModeChange,
  phone,
  tools,
  end,
  children,
}: {
  mode: WorkflowMode;
  onModeChange: (mode: WorkflowMode) => void;
  phone: boolean;
  /** The tools of the mounted canvas; used only while the graph is shown. */
  tools: CanvasTools | null;
  /** After the zoom, at the right edge. */
  end?: ReactNode;
  children?: ReactNode;
}): JSX.Element => (
  <ViewBar
    label="Workflow"
    end={
      <>
        {mode === "graph" && !phone && <ZoomTools tools={tools} />}
        {end}
      </>
    }
  >
    <BarGroup>
      {(phone ? PHONE_MODES : MODES).map((choice) => (
        <ToggleButton
          key={choice.value}
          size="small"
          appearance="subtle"
          checked={mode === choice.value}
          onClick={() => onModeChange(choice.value)}
        >
          {choice.label}
        </ToggleButton>
      ))}
    </BarGroup>
    {children && <BarDivider />}
    {children}
  </ViewBar>
);
