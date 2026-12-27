/**
 * Experiment · Workflow: the bound workflow as a graph, with what its runs
 * say about each task, or as its source.
 *
 * - Reading leaves out implied links; Edit shows every link and is only there
 *   for a document workflow (a code workflow is edited where it is written).
 * - Unsaved edits mark the editor tab with ●; ⌘S saves; leaving asks; a failed
 *   save is one band and the edit is kept.
 */
import { Button, makeStyles } from "@fluentui/react-components";
import {
  ArrowRedoRegular,
  ArrowUndoRegular,
  CheckmarkCircleRegular,
  ClockRegular,
  EditRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQueries } from "@tanstack/react-query";
import { type JSX, useCallback, useMemo, useState } from "react";
import { workflowApi } from "@/api";
import { BarGroup, Fact, IconAction, Muted, PaneSection, View } from "@/app/components/entity/view";
import { experimentPath } from "@/app/entities/paths";
import { useUnsavedEdits } from "@/app/shell/useUnsavedEdits";
import { executionJournalQueryOptions } from "@/app/state/entityQueries";
import type {
  ExperimentSummary,
  RunSummary,
  ScopedRendererProps,
  WorkflowSummary,
} from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { formatDuration } from "@/lib/format";
import { type CanvasTools, FlowgramCanvas, type NodeReadout } from "./flowgram-canvas";
import {
  buildFlowgramDocument,
  type FlowgramDocument,
  flowgramDocToTaskGraphJson,
  normalizeTaskGraph,
  readingDocument,
  taskGraphToWireDocument,
} from "./flowgram-document";
import { roundCounts, taskPlace, taskStats } from "./graphFacts";
import { TaskPane, TaskRows } from "./TaskPane";
import type { TaskGraphJson } from "./task-graph-ir";
import { WorkflowBar, type WorkflowMode } from "./WorkflowBar";
import { prettySource, WorkflowSource } from "./WorkflowSource";
import { WorkflowTaskList } from "./WorkflowTaskList";
import { workflowEditPolicy } from "./workflowEditPolicy";

/** The newest runs whose journals the graph reads: enough for a median, few enough to load. */
const RUNS_READ = 100;
const JOURNAL_STALE_MS = 60_000;

const useStyles = makeStyles({
  canvas: { flexGrow: 1, minHeight: 0, minWidth: 0, position: "relative" },
});

type WorkflowProps = ScopedRendererProps<"experiments" | "runs" | "workflows" | "workspaces">;

const combineJournals = (
  results: readonly { data?: Record<string, unknown> | null }[],
): TaskGraphJson[] => results.flatMap(({ data }) => (data ? [normalizeTaskGraph(data)] : []));

/** The journals of the newest runs' latest attempts. */
const useRunJournals = (runs: readonly RunSummary[], experimentId: string): TaskGraphJson[] => {
  const queries = useMemo(
    () =>
      runs
        .filter((run) => run.experimentId === experimentId)
        .flatMap((run) => {
          const attempt = run.executionHistory.at(-1);
          return attempt ? [{ run, attempt }] : [];
        })
        .sort((a, b) => b.attempt.createdAt.localeCompare(a.attempt.createdAt))
        .slice(0, RUNS_READ)
        .map(({ run, attempt }) => ({
          ...executionJournalQueryOptions(
            run.projectId,
            run.experimentId,
            run.id,
            attempt.executionId,
          ),
          staleTime: JOURNAL_STALE_MS,
        })),
    [runs, experimentId],
  );
  return useQueries({ queries, combine: combineJournals });
};

export const WorkflowGraphViewer = (props: WorkflowProps): JSX.Element => {
  const workflow = props.snapshot.workflows.find((item) => item.id === props.selection.objectId);
  const experiment = props.snapshot.experiments.find((item) => item.id === workflow?.experimentId);
  if (!workflow || !experiment) {
    return <WorkbenchOperationState kind="empty" title="No workflow data found" />;
  }
  return (
    <WorkflowDocument
      key={workflow.id}
      workflow={workflow}
      experiment={experiment}
      runs={props.snapshot.runs}
      onRefresh={props.onRefresh}
    />
  );
};

/** Unsaved edits of a document workflow: one graph or one source text, and saving either. */
const useWorkflowEdits = (
  workflow: WorkflowSummary,
  experiment: ExperimentSummary,
  onRefresh: () => void,
) => {
  const [saved, setSaved] = useState<TaskGraphJson | null>(null);
  const graph = saved ?? workflow.graph ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<FlowgramDocument | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    setDraft(null);
    setText(null);
    setError(null);
    setEditing(false);
  }, []);

  const save = async (): Promise<void> => {
    if (!graph || (draft === null && text === null)) return;
    setSaving(true);
    setError(null);
    try {
      const wire =
        text !== null
          ? (JSON.parse(text) as Record<string, unknown>)
          : taskGraphToWireDocument(flowgramDocToTaskGraphJson(draft as FlowgramDocument, graph));
      const persisted = await workflowApi.save(experiment.projectId, experiment.id, wire);
      setSaved(normalizeTaskGraph(persisted));
      stop();
      onRefresh();
    } catch (failure) {
      // The edit stays, so it can be corrected and saved again.
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSaving(false);
    }
  };

  return {
    graph,
    savedHere: saved !== null,
    editing,
    edit: () => setEditing(true),
    stop,
    draft,
    setDraft,
    text,
    setText,
    dirty: draft !== null || text !== null,
    saving,
    save,
    error,
    dismissError: () => setError(null),
  };
};

const WorkflowDocument = ({
  workflow,
  experiment,
  runs,
  onRefresh,
}: {
  workflow: WorkflowSummary;
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  onRefresh: () => void;
}): JSX.Element => {
  const styles = useStyles();
  const phone = useIsMobile();
  const [chosen, setMode] = useState<WorkflowMode | null>(null);
  const mode: WorkflowMode = chosen ?? (phone ? "list" : "graph");
  const [selected, setSelected] = useState<string | null>(null);
  const [tools, setTools] = useState<CanvasTools | null>(null);
  const edits = useWorkflowEdits(workflow, experiment, onRefresh);
  const { graph, editing } = edits;
  // What an editable canvas starts from: it reads its document once, when it mounts.
  const [start, setStart] = useState<FlowgramDocument | null>(null);

  const journals = useRunJournals(runs, experiment.id);
  const stats = useMemo(() => taskStats(journals), [journals]);
  const document = useMemo(() => {
    if (!graph) return null;
    return editing ? (start ?? buildFlowgramDocument(graph)) : readingDocument(graph);
  }, [graph, editing, start]);
  const sourceText = useMemo(
    () =>
      !edits.savedHere && experiment.workflowSource
        ? prettySource(experiment.workflowSource)
        : graph
          ? JSON.stringify(taskGraphToWireDocument(graph), null, 2)
          : null,
    [edits.savedHere, experiment.workflowSource, graph],
  );

  const leaveDialog = useUnsavedEdits({
    dirty: edits.dirty,
    saving: edits.saving,
    onSave: () => void edits.save(),
    subject: `the ${experiment.name} workflow`,
    markPath: experimentPath(experiment.projectId, experiment.id),
  });

  const editable = workflowEditPolicy(experiment.workflowKind).mode === "edit" && !phone;
  const isEmpty = !document || document.nodes.length === 0;
  const readouts = new Map<string, NodeReadout>(
    (graph?.task_configs ?? []).map(({ id }) => {
      const { done, median } = stats.get(id) ?? { done: 0, median: null };
      const note =
        done > 0
          ? [`${done} done`, median === null ? "" : formatDuration(median)]
              .filter(Boolean)
              .join(" · ")
          : null;
      return [id, { title: id, note, selected: id === selected }];
    }),
  );
  const changeMode = (next: WorkflowMode): void => {
    setStart(edits.draft);
    setMode(next);
  };
  const stopEditing = (): void => {
    setStart(null);
    edits.stop();
  };

  const editTools = editing ? (
    <>
      {tools && mode === "graph" && (
        <BarGroup>
          <IconAction label="Undo" icon={ArrowUndoRegular} onClick={tools.undo} />
          <IconAction label="Redo" icon={ArrowRedoRegular} onClick={tools.redo} />
        </BarGroup>
      )}
      <BarGroup>
        <Button size="small" appearance="subtle" disabled={edits.saving} onClick={stopEditing}>
          {edits.dirty ? "Discard" : "Done"}
        </Button>
        <Button
          size="small"
          disabled={!edits.dirty || edits.saving}
          onClick={() => void edits.save()}
        >
          {edits.saving ? "Saving…" : "Save"}
        </Button>
      </BarGroup>
    </>
  ) : editable ? (
    <Button
      size="small"
      icon={<EditRegular />}
      onClick={() => {
        setSelected(null);
        edits.edit();
      }}
    >
      Edit
    </Button>
  ) : null;

  return (
    <View>
      <WorkflowBar
        mode={mode}
        onModeChange={changeMode}
        phone={phone}
        tools={isEmpty ? null : tools}
        end={editTools}
      >
        <Muted>
          {graph?.task_configs.length ?? 0} tasks
          {journals.length > 0 ? `, median times of ${journals.length} runs` : ""}
        </Muted>
      </WorkflowBar>
      {edits.error && (
        <ErrorBar
          sentence="Could not save the workflow."
          dismiss={edits.dismissError}
          detail={edits.error}
        />
      )}
      <div className={styles.canvas}>
        {mode === "source" ? (
          <WorkflowSource
            kind={experiment.workflowKind}
            file={experiment.workflowFile}
            text={edits.text ?? sourceText}
            onChange={
              editing && edits.draft === null
                ? (next) => edits.setText(next === sourceText ? null : next)
                : undefined
            }
          />
        ) : isEmpty || !graph ? (
          <WorkbenchOperationState kind="empty" title="No tasks in this workflow yet" />
        ) : mode === "list" ? (
          <WorkflowTaskList graph={graph} onPreview={setSelected} />
        ) : (
          <FlowgramCanvas
            key={editing ? "edit" : "read"}
            document={document}
            nodeReadouts={editing ? undefined : readouts}
            editable={editing && edits.text === null}
            definition
            onTools={setTools}
            onChange={(next) => edits.setDraft(next ?? start)}
            onNodeClick={editing ? undefined : setSelected}
          />
        )}
      </div>
      {graph && selected && !editing && mode !== "source" && (
        <DefinitionPane
          graph={graph}
          journals={journals}
          stats={stats.get(selected)}
          taskId={selected}
          onSelect={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
      {leaveDialog}
    </View>
  );
};

/** The selected task of a definition: what it is linked to, and how it went over the runs. */
const DefinitionPane = ({
  graph,
  journals,
  stats,
  taskId,
  onSelect,
  onClose,
}: {
  graph: TaskGraphJson;
  journals: readonly TaskGraphJson[];
  stats: { done: number; median: number | null } | undefined;
  taskId: string;
  onSelect: (taskId: string) => void;
  onClose: () => void;
}): JSX.Element => {
  const { loop, parallel } = taskPlace(graph, taskId);
  const rounds = loop ? roundCounts(journals, loop.until) : [];
  return (
    <TaskPane
      graph={graph}
      taskId={taskId}
      facts={
        <>
          <Fact icon={ClockRegular} label="Median time">
            {stats?.median == null ? null : formatDuration(stats.median)}
          </Fact>
          <Fact icon={CheckmarkCircleRegular} label="Runs done">
            {journals.length > 0 ? `${stats?.done ?? 0} of ${journals.length}` : null}
          </Fact>
        </>
      }
      block={
        loop ? (
          <PaneSection title="Loop" controls={<Muted>at most {loop.maxRounds} rounds</Muted>}>
            <TaskRows
              rows={rounds.map((item) => ({
                key: `${item.rounds}`,
                name: `${item.rounds} ${item.rounds === 1 ? "round" : "rounds"}`,
                value: `${item.runs} ${item.runs === 1 ? "run" : "runs"}`,
              }))}
            />
          </PaneSection>
        ) : parallel ? (
          <PaneSection title="Parallel">
            <Muted>
              once per element of {parallel.mapOver}, at most {parallel.maxConcurrency} at once
            </Muted>
          </PaneSection>
        ) : null
      }
      onSelect={onSelect}
      onClose={onClose}
    />
  );
};
