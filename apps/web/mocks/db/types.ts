import type { RunResponse } from "../../src/api/generated/models/RunResponse";

/**
 * A run as the mock data states it: the attempts in `executionHistory`, from
 * which `setRun` builds the `executions` the API answers with.
 */
export type MockRun = Pick<
  RunResponse,
  "id" | "name" | "path" | "projectId" | "experimentId" | "created"
> &
  Partial<RunResponse> & {
    status?: string;
    results?: Record<string, unknown>;
    profile?: string | null;
    configHash?: string | null;
    executorInfo?: Record<string, unknown>;
    executionHistory?: Array<{
      executionId: string;
      startedAt: string;
      finishedAt?: string | null;
      status: string;
      schedulerJobId?: string | null;
    }>;
    error?: ({ message?: string } & Record<string, unknown>) | null;
  };
