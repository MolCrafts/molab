/** Compute targets and the schedulers behind them, as settings and dialogs read them. */

import { queryOptions, useQuery } from "@tanstack/react-query";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { MolqService } from "@/api/generated/services/MolqService";
import { TargetsService } from "@/api/generated/services/TargetsService";

export const targetsQueryOptions = () =>
  queryOptions({
    queryKey: ["targets", "list"],
    queryFn: async () => (await TargetsService.listTargetsEndpoint()).targets,
    staleTime: 60_000,
  });

export const destinationsQueryOptions = () =>
  queryOptions({
    queryKey: ["targets", "destinations"],
    queryFn: () => MolqService.listDestinations(),
    staleTime: 60_000,
  });

/** molq's name for running a job as a plain process: it has no queue and grants nothing. */
const NO_QUEUE = "shell";

/**
 * Whether jobs on a cluster can ask for resources; null until that is known. A
 * destination that cannot be looked up may be a real queue, so it can.
 */
export const useTakesResources = (clusterId: string | null | undefined): boolean | null => {
  const destinations = useQuery({ ...destinationsQueryOptions(), enabled: Boolean(clusterId) });
  if (!clusterId) return false;
  if (destinations.isPending) return null;
  const found = destinations.data?.destinations.find(({ id }) => id === clusterId);
  return found?.scheduler !== NO_QUEUE;
};

/** The registered target called `name`, and whether its jobs can ask for resources. */
export const useJobTarget = (
  name: string,
  enabled: boolean,
): { target: TargetResponse | undefined; takesResources: boolean | null } => {
  const targets = useQuery({ ...targetsQueryOptions(), enabled });
  const target = targets.data?.find((item) => item.name === name);
  return { target, takesResources: useTakesResources(enabled ? target?.clusterId : null) };
};
