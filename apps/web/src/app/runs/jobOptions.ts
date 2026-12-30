/**
 * The options one scheduler job is submitted with, as a form holds them. The
 * server reads the same options off `molab run` flags and target defaults.
 */

import type { JobRequest } from "@/api/generated/models/JobRequest";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { attemptTarget } from "@/app/renderers/run/runStory";
import type { ExecutionRecordSummary } from "@/app/types";
import type { ParameterFieldDescriptor } from "@/components/workbench";

export type ResourceOption = Exclude<keyof JobRequest, "python" | "preamble">;
export type ResourceOptions = Pick<JobRequest, ResourceOption>;

export const RESOURCE_FIELDS: readonly (ParameterFieldDescriptor & { name: ResourceOption })[] = [
  { name: "time", label: "Time limit", type: "text", default: null },
  { name: "partition", label: "Partition", type: "text", default: null },
  { name: "account", label: "Account", type: "text", default: null },
  { name: "qos", label: "QoS", type: "text", default: null },
  { name: "cpus", label: "CPUs", type: "integer", default: null },
  { name: "mem", label: "Memory", type: "text", default: null },
  { name: "gpus", label: "GPUs", type: "integer", default: null },
  { name: "gpu_type", label: "GPU model", type: "text", default: null },
];

/** An emptied field asks for nothing: the scheduler's own default then holds. */
const written = (value: unknown): unknown => {
  const text = typeof value === "string" ? value.trim() : value;
  return text === "" || text === undefined ? null : text;
};

/** Every resource option of `job`, the ones it does not ask for as null. */
export const resourceOptions = (job: Readonly<Record<string, unknown>>): ResourceOptions =>
  Object.fromEntries(RESOURCE_FIELDS.map(({ name }) => [name, written(job[name])]));

/**
 * The `job` a new attempt is submitted with. Where the form was not shown
 * (`takesResources` false) every option is cleared, so that one the scheduler
 * refuses is not inherited; while that is unknown the server's choice stands.
 */
export const submittedJob = (
  target: TargetResponse | undefined,
  takesResources: boolean | null,
  options: ResourceOptions,
): { job?: ResourceOptions } =>
  target?.clusterId && takesResources !== null
    ? { job: resourceOptions(takesResources ? options : {}) }
    : {};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What an attempt's record says its job asked for. */
export const recordedJob = (
  executor: Readonly<Record<string, unknown>> | null | undefined,
): Record<string, unknown> | null => (isRecord(executor?.job) ? executor.job : null);

/**
 * What the next job on `target` asks for unless told otherwise: what the
 * attempt it continues from did there, else the target's defaults.
 */
export const startingOptions = (
  target: TargetResponse | undefined,
  base: ExecutionRecordSummary | null,
): ResourceOptions => {
  const same = base !== null && target !== undefined && attemptTarget(base) === target.name;
  return resourceOptions((same ? recordedJob(base.executor) : null) ?? target?.job ?? {});
};
