/**
 * task_graph_ir — the SOLE client-side workflow IR type.
 *
 * Aligned with the backend serialized-IR shape (spec 01): a workflow is a flat
 * list of `task_configs` plus `links` carrying a `kind`, with each task able to
 * declare an explicit canvas `position`. Every workflow surface in the UI
 * (canvas viewers, the inline plan preview, the forward flowgram-document
 * builder) consumes this one type — there is no second `{nodes, edges}` IR.
 */

export interface TaskNodePosition {
  x: number;
  y: number;
}

export interface TaskNodeJson {
  /** Stable task identifier (the DAG node id). */
  id: string;
  /** Task type / kind (e.g. `molcrafts.typify`). */
  type: string;
  /** Optional human-facing label; defaults to `type` when absent. */
  label?: string;
  /** Explicit canvas position; absent → deterministic fallback layout. */
  position?: TaskNodePosition;
  /** Static node configuration / inputs carried from the IR. */
  config?: Record<string, unknown>;
  /**
   * Values the task returned (`outputs` on the execution journal). Scalars
   * such as a formula, and paths of files it wrote. Absent on a definition
   * graph that has not run.
   */
  outputs?: Record<string, unknown>;
  /** Execution status (`pending` / `running` / `completed` / `failed` / `skipped`). */
  status?: string;
  /** When the engine journalled the task as running (`started_at`). Absent until it starts. */
  startedAt?: string;
  /** When it completed, failed or was skipped (`finished_at`). Absent while running. */
  finishedAt?: string;
  /**
   * The failure message recorded when this node's `status` is `failed` (the
   * exception's `type: message`, persisted to the execution's workflow.json).
   * Absent for non-failed nodes. Lets the canvas show WHY a node broke.
   */
  error?: string;
  /**
   * The task's own source code (the `@wf.task`-decorated function body), carried
   * from the IR so the inspector can show what this node actually runs. Absent
   * when the IR was produced without per-task source capture.
   */
  source?: string;
  /** The attempt whose result this one reused instead of running the task. */
  reusedFrom?: string;
  /** The start of what the task returned, as text. */
  outputPreview?: string;
  /** Runtime parameters (if any). */
  params?: Record<string, unknown>;
  /** Free-form per-node metadata. */
  metadata?: Record<string, unknown>;
  /**
   * When this node is a `SubWorkflow`, the inner workflow's graph IR — so the
   * canvas can mark it with a distinct badge and drill into the inner topology
   * (read-only). Absent for ordinary task / actor nodes.
   */
  subworkflow?: TaskGraphJson;
}

export interface EdgeJson {
  /** Source task id. */
  from: string;
  /** Target task id. */
  to: string;
  /** Link semantics — e.g. `data` / `control` / `dependency`. */
  kind?: string;
  /** Execution status (`pending` / `running` / `completed` / `failed`). */
  status?: string;
}

/** Tasks repeated until the `until` task leaves the loop, `maxRounds` at most. */
export interface LoopJson {
  until: string;
  body: string[];
  onExit: string;
  maxRounds: number;
  /** One entry per round the attempt started; empty on a definition. */
  rounds: { status: string; startedAt?: string; finishedAt?: string }[];
}

/** A task run once per element of what `mapOver` returned. */
export interface ParallelJson {
  mapOver: string;
  body: string;
  join: string;
  maxConcurrency: number;
  /** How many elements the attempt runs, and how many are in each state. */
  width: number | null;
  elements: { status: string; count: number }[];
}

export interface TaskGraphJson {
  name?: string;
  task_configs: TaskNodeJson[];
  links: EdgeJson[];
  loops?: LoopJson[];
  parallels?: ParallelJson[];
  entries?: string[];
  metadata?: Record<string, unknown>;
}
