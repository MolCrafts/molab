/**
 * TypeScript mirrors of the backend `WorkspaceRunsResponse` shape.
 *
 * Kept hand-written rather than pulled from the generated OpenAPI client so
 * the runs feature module compiles before `npm run generate:api` is re-run.
 */

export interface WorkspaceExecutionRow {
  executionId: string;
  runId: string;
  mode: string;
  status: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationSeconds: number | null;
  errorMessage?: string | null;
  basedOnExecutionId: string | null;
  schedulerJobId: string | null;
  backend: string | null;
  backendMetadata: Record<string, string>;
  /** A live attempt's newest task event or metric record (server-read); null once sealed. */
  lastActivityAt?: string | null;
  /** The server's display status (a ZombieRun failure reads "interrupted"). */
  displayStatus?: string | null;
  /** Why a stopped attempt stopped. */
  outcomeReason?: string | null;
}

/** Who marked a failed or interrupted run resolved, and when. */
export interface RunResolution {
  executionId: string;
  resolvedAt: string;
  resolvedBy: string;
}

/** The rerun of the same system and kind that finished after this run. */
export interface RunSupersededBy {
  runId: string;
  /** Its job id(s), comma-joined ("6825293,6825294"). */
  jobLabel: string;
  status: string;
}

export interface RunStatusSummary {
  total: number;
  active: number;
  notStarted: boolean;
  byStatus: Record<string, number>;
}

export interface WorkspaceRunRow {
  id: string;
  name: string;
  /** Stamped by the client (`runTitle`): its experiment's varying parameter values. */
  title?: string;
  /**
   * Served-workspace key this row was fetched from.
   *
   * Stamped by the client, not the server: `/api/workspace/runs` answers for
   * whichever workspace the request selected, so only the caller knows which
   * one it asked. Without it a run id is ambiguous the moment two workspaces
   * are served — `run-001` exists in most of them.
   */
  workspaceKey: string;
  /**
   * Workspace-relative directory, as the server reported it.
   *
   * Never rebuilt from ids: every segment is a name — a project slug, an
   * experiment slug, a run's parameters — and an experiment whose id is a
   * UUIDv7 lives in a directory named after itself, so a composed path points
   * nowhere.
   */
  path: string;
  projectId: string;
  projectName: string;
  experimentId: string;
  experimentName: string;
  definitionHash: string;
  experimentRevisionId: string;
  /** Asset ids this run opens. */
  inputs: string[];
  targetHint: string | null;
  statusSummary: RunStatusSummary;
  parameters: Record<string, unknown>;
  createdAt: string;
  executions: WorkspaceExecutionRow[];
  /** The run's display status, as the server reads it. */
  displayStatus?: string | null;
  /** Open until someone marks a failed or interrupted run resolved (owner decision 4). */
  attention?: "open" | "resolved" | null;
  resolution?: RunResolution | null;
  supersededBy?: RunSupersededBy | null;
}

export interface WorkspaceRunsStats {
  totalRuns: number;
  totalExecutions: number;
  activeExecutions: number;
  byStatus: Record<string, number>;
}

export interface WorkspaceRunsResponse {
  runs: WorkspaceRunRow[];
  stats: WorkspaceRunsStats;
  total: number;
  truncated: boolean;
}

/** How recently a run's latest attempt finished: the Finished facet (absent: any time). */
export type RunsFinishedWindow = "24h" | "7d";

export interface WorkspaceRunsFilters {
  projectId?: string[];
  experimentId?: string[];
  backend?: string[];
  cluster?: string[];
  target?: string[];
  status?: string[];
  finished?: RunsFinishedWindow;
  /** The filter bar's free tokens (`driver:ase timestep_fs>1 nve`), as `runsFilter` reads them. */
  q?: string;
  limit?: number;
}
