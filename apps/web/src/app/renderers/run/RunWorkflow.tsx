/**
 * Run · Workflow: the run's graph with one attempt's task states, and the
 * selected task in a pane under it. The graph comes from the definition the
 * run started with, so it keeps its place while the states change.
 */

import { Button, makeStyles } from "@fluentui/react-components";
import {
  CalendarRegular,
  ClockRegular,
  DataTrendingRegular,
  DocumentTextRegular,
  HistoryRegular,
  LocationTargetSquareRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useMemo, useState } from "react";
import { Fact, IconAction, Muted, PaneSection, View } from "@/app/components/entity/view";
import { AttemptPicker } from "@/app/renderers/run/RunAttemptList";
import { type TaskRow, taskRows } from "@/app/renderers/run/runTasks";
import { percentText, taskProgress } from "@/app/renderers/run/taskProgress";
import { useAttemptJournals, useNow } from "@/app/renderers/run/useAttemptJournals";
import { useAttemptMetrics } from "@/app/renderers/run/useAttemptMetrics";
import type { ExecutionRecordSummary, ObjectView, RendererSnapshot, RunSummary } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusBadge, StatusIcon } from "@/components/workbench/StatusBadge";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { formatDateTime, formatDuration, formatElapsed } from "@/lib/format";
import {
  type CanvasTools,
  FlowgramCanvas,
  type NodeReadout,
} from "@/plugins/workflow/flowgram-canvas";
import { parseTaskGraphIr, readingDocument } from "@/plugins/workflow/flowgram-document";
import { taskPlace } from "@/plugins/workflow/graphFacts";
import { TaskPane, TaskRows, TaskText } from "@/plugins/workflow/TaskPane";
import type { TaskGraphJson } from "@/plugins/workflow/task-graph-ir";
import { WorkflowBar, type WorkflowMode } from "@/plugins/workflow/WorkflowBar";
import { prettySource, WorkflowSource } from "@/plugins/workflow/WorkflowSource";
import { WorkflowTaskList } from "@/plugins/workflow/WorkflowTaskList";

export interface RunWorkflowProps {
  run: RunSummary;
  /** The attempt whose task states the graph shows. */
  attempt: ExecutionRecordSummary | null;
  snapshot: RendererSnapshot;
  onSelectAttempt: (executionId: string) => void;
  /** Go to another tab of the run (Metrics, Files). */
  onOpenTab: (tab: ObjectView) => void;
}

const useStyles = makeStyles({
  canvas: { flexGrow: 1, minHeight: 0, minWidth: 0, position: "relative" },
});

const dotted = (parts: readonly (string | null | undefined)[]): string =>
  parts.filter(Boolean).join(" · ");

/** The quiet line under a node's name: what is worth knowing at a glance. */
export const taskNote = (row: TaskRow, graph: TaskGraphJson): string => {
  if (row.status === "none") return "";
  const { loop } = taskPlace(graph, row.id);
  const round =
    loop?.until === row.id && loop.rounds.length > 0
      ? `round ${loop.rounds.length} of ${loop.maxRounds}`
      : null;
  if (row.progress) return percentText(row.progress.fraction);
  return dotted([
    round ?? (row.seconds === null ? null : formatDuration(row.seconds)),
    row.from ? `from ${row.from}` : null,
  ]);
};

const LoopSection = ({ graph, taskId }: { graph: TaskGraphJson; taskId: string }) => {
  const { loop } = taskPlace(graph, taskId);
  if (!loop || loop.rounds.length === 0) return null;
  return (
    <PaneSection title="Loop" controls={<Muted>at most {loop.maxRounds} rounds</Muted>}>
      <TaskRows
        rows={loop.rounds.map((round, index) => ({
          key: `${index}`,
          mark: <StatusIcon status={round.status} />,
          name: `round ${index + 1}`,
          value: formatElapsed(round.startedAt, round.finishedAt),
        }))}
      />
    </PaneSection>
  );
};

const ParallelSection = ({
  graph,
  row,
}: {
  graph: TaskGraphJson;
  row: TaskRow;
}): JSX.Element | null => {
  const { parallel } = taskPlace(graph, row.id);
  if (!parallel || parallel.width === null) return null;
  const parts = row.progress?.parts ?? [];
  return (
    <PaneSection title="Parallel" controls={<Muted>{parallel.width} at once</Muted>}>
      <TaskRows
        rows={
          parts.length > 0
            ? parts.map((part) => ({
                key: part.label,
                mark: <StatusIcon status={part.fraction < 1 ? "running" : "succeeded"} />,
                name: part.label,
                value: percentText(part.fraction),
              }))
            : parallel.elements
                .filter((element) => element.count > 0)
                .map((element) => ({
                  key: element.status,
                  mark: <StatusIcon status={element.status} />,
                  name: element.status,
                  value: element.count,
                }))
        }
      />
    </PaneSection>
  );
};

export const RunWorkflow = ({
  run,
  attempt,
  snapshot,
  onSelectAttempt,
  onOpenTab,
}: RunWorkflowProps): JSX.Element => {
  const styles = useStyles();
  const phone = useIsMobile();
  const [chosen, setMode] = useState<WorkflowMode | null>(null);
  const mode: WorkflowMode = chosen ?? (phone ? "list" : "graph");
  const [selected, setSelected] = useState<string | null>(null);
  const [tools, setTools] = useState<CanvasTools | null>(null);
  const { graphs, pending, error } = useAttemptJournals(run, attempt);
  const metrics = useAttemptMetrics(run, attempt);
  const now = useNow(attempt?.status === "running");
  const progress = useMemo(() => taskProgress(metrics.data?.records), [metrics.data]);
  const journal = attempt ? graphs.get(attempt.executionId) : undefined;
  const rows = attempt ? taskRows(attempt.executionId, graphs, progress, now) : [];
  const definition = useMemo(() => parseTaskGraphIr(run.workflowSource), [run.workflowSource]);
  const drawn = definition ?? journal;
  const document = useMemo(() => (drawn ? readingDocument(drawn) : null), [drawn]);

  if (pending && !drawn) {
    return <WorkbenchOperationState kind="loading" title="Loading workflow…" />;
  }
  if (!drawn || !document) {
    return <WorkbenchOperationState kind="empty" title="This run recorded no workflow" />;
  }

  const graph = journal ?? drawn;
  const rowOf = new Map(rows.map((row) => [row.id, row]));
  const readouts = new Map<string, NodeReadout>(
    drawn.task_configs.map((task) => {
      const row = rowOf.get(task.id);
      const width = taskPlace(graph, task.id).parallel?.width;
      return [
        task.id,
        {
          title: width ? `${task.id} ×${width}` : task.id,
          status: row?.status ?? "none",
          note: row ? taskNote(row, graph) : "",
          selected: task.id === selected,
        },
      ];
    }),
  );
  const running = rows.find((row) => row.status === "running");
  const row = selected ? rowOf.get(selected) : undefined;
  const task = graph.task_configs.find((item) => item.id === selected);
  const experiment = snapshot.experiments.find((item) => item.id === run.experimentId);
  const text = task?.error ?? task?.outputPreview;
  const { loop, parallel } = selected ? taskPlace(graph, selected) : { loop: null, parallel: null };

  return (
    <View>
      <WorkflowBar
        mode={mode}
        onModeChange={setMode}
        phone={phone}
        tools={tools}
        end={
          running && mode === "graph" ? (
            <IconAction
              label="Go to the running task"
              icon={LocationTargetSquareRegular}
              onClick={() => {
                setSelected(running.id);
                tools?.reveal(running.id);
              }}
            />
          ) : null
        }
      >
        <AttemptPicker
          history={run.executionHistory}
          selected={attempt?.executionId ?? null}
          onSelect={onSelectAttempt}
        />
      </WorkflowBar>
      {error && <ErrorBar sentence="Could not load the attempt's tasks." detail={error.message} />}
      <div className={styles.canvas}>
        {mode === "source" ? (
          <WorkflowSource
            kind={experiment?.workflowKind}
            file={experiment?.workflowFile}
            text={run.workflowSource && prettySource(run.workflowSource)}
          />
        ) : mode === "list" ? (
          <WorkflowTaskList graph={drawn} onPreview={setSelected} />
        ) : (
          <FlowgramCanvas
            document={document}
            nodeReadouts={readouts}
            onTools={setTools}
            onNodeClick={setSelected}
          />
        )}
      </div>
      {row && task && mode !== "source" && (
        <TaskPane
          graph={graph}
          taskId={row.id}
          title={row.label}
          aside={<StatusBadge status={row.status} />}
          actions={
            <>
              <Button
                size="small"
                appearance="subtle"
                icon={<DataTrendingRegular />}
                onClick={() => onOpenTab("metrics")}
              >
                Metrics
              </Button>
              <Button
                size="small"
                appearance="subtle"
                icon={<DocumentTextRegular />}
                onClick={() => onOpenTab("files")}
              >
                Files
              </Button>
            </>
          }
          facts={
            <>
              <Fact icon={ClockRegular} label="Elapsed">
                {row.seconds === null ? null : formatDuration(row.seconds)}
              </Fact>
              <Fact icon={CalendarRegular} label="Started">
                {row.from ? null : formatDateTime(task.startedAt)}
              </Fact>
              <Fact icon={HistoryRegular} label="Result reused from">
                {row.from ? `from ${row.from}` : null}
              </Fact>
            </>
          }
          block={
            loop && loop.rounds.length > 0 ? (
              <LoopSection graph={graph} taskId={row.id} />
            ) : parallel && parallel.width !== null ? (
              <ParallelSection graph={graph} row={row} />
            ) : null
          }
          text={
            text ? (
              <PaneSection title={task.error ? "Error" : "Output"}>
                <TaskText>{text}</TaskText>
              </PaneSection>
            ) : null
          }
          onSelect={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
    </View>
  );
};
