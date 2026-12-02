import { FailureMessage } from "@/components/FailureMessage";
/**
 * Settings › Compute targets (L11): each target is a setting — its name,
 * "Local / cluster · scratch path · last test" as the description, and Test
 * connection / Remove under it; a test lists its checks right there. Adding
 * is the last setting.
 */

import { Button, Tooltip } from "@fluentui/react-components";
import { DeleteRegular } from "@fluentui/react-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { TargetResponse } from "@/api/generated/models/TargetResponse";
import { TargetsService } from "@/api/generated/services/TargetsService";
import { usePermissions } from "@/app/auth";
import { SettingActions, SettingItem } from "@/components/settings";
import { AddTargetDialog } from "./AddTargetDialog";
import { TestChecks, type TestOutcome, TestStatus } from "./ConnectionTest";
import { settingsKeys } from "./settingsKeys";
import type { SettingEntry } from "./settingsModel";

const message = (error: unknown, fallback: string): string =>
  error instanceof Error ? error.message : fallback;

export const useComputeTargets = () =>
  useQuery({
    queryKey: settingsKeys.computeTargets(),
    queryFn: async () => (await TargetsService.listTargetsEndpoint()).targets,
  });

export const useComputeTargetEntries = (): SettingEntry[] => {
  const { writeDeniedReason } = usePermissions();
  const queryClient = useQueryClient();
  const list = useComputeTargets();
  const [busy, setBusy] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, TestOutcome>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const invalidate = (): Promise<void> =>
    queryClient.invalidateQueries({ queryKey: settingsKeys.computeTargets() });
  const remove = useMutation({
    mutationFn: (name: string) => TargetsService.deleteTargetEndpoint(name),
    onSuccess: invalidate,
  });

  const run = async (
    name: string,
    action: () => Promise<void>,
    fallback: string,
  ): Promise<void> => {
    setBusy(name);
    setErrors(({ [name]: _cleared, ...rest }) => rest);
    try {
      await action();
    } catch (error) {
      setErrors((current) => ({ ...current, [name]: message(error, fallback) }));
    } finally {
      setBusy(null);
    }
  };

  const targetEntry = (target: TargetResponse): SettingEntry => {
    const outcome = outcomes[target.name] ?? null;
    const disabled = busy === target.name || Boolean(writeDeniedReason);
    const where = target.isRemote ? (target.clusterId ?? "Remote") : "Local";
    return {
      id: `target:${target.name}`,
      title: target.name,
      description: `${where} ${target.scratchRoot}`,
      keywords: ["compute target"],
      render: (category) => (
        <SettingItem
          key={target.name}
          id={`target-${target.name}`}
          category={category}
          title={target.name}
          description={
            <span>
              {where} · <code>{target.scratchRoot}</code> · <TestStatus outcome={outcome} />
            </span>
          }
        >
          <SettingActions>
            <Button
              disabled={disabled}
              onClick={() =>
                void run(
                  target.name,
                  async () => {
                    const result = await TargetsService.testTargetEndpoint(target.name);
                    setOutcomes((current) => ({
                      ...current,
                      [target.name]: { result, at: Date.now() },
                    }));
                  },
                  "Could not test the target",
                )
              }
            >
              Test connection
            </Button>
            <Tooltip content="Remove" relationship="label">
              <Button
                icon={<DeleteRegular />}
                disabled={disabled}
                onClick={() =>
                  void run(
                    target.name,
                    () => remove.mutateAsync(target.name).then(() => undefined),
                    "Could not remove the target",
                  )
                }
              />
            </Tooltip>
          </SettingActions>
          <TestChecks outcome={outcome} />
          {errors[target.name] ? (
            <FailureMessage title="Could not update the compute target">
              {errors[target.name]}
            </FailureMessage>
          ) : null}
        </SettingItem>
      ),
    };
  };

  const add: SettingEntry = {
    id: "target:add",
    title: "Add a compute target",
    description: "A local directory, or a cluster reached over SSH.",
    render: (category) => (
      <SettingItem
        key="add"
        id="target-add"
        category={category}
        title="Add a compute target"
        description="A local directory, or a cluster reached over SSH."
      >
        <SettingActions>
          {writeDeniedReason ? (
            <Button disabled title={writeDeniedReason}>
              Add compute target
            </Button>
          ) : (
            <AddTargetDialog
              trigger={<Button>Add compute target</Button>}
              onCreated={() => void invalidate()}
            />
          )}
        </SettingActions>
      </SettingItem>
    ),
  };

  if (list.isPending || list.isError) {
    const text = list.isPending
      ? "Loading…"
      : message(list.error, "Could not list compute targets");
    return [
      {
        id: "target:status",
        title: "Compute targets",
        render: (category) => (
          <SettingItem key="status" category={category} title="Compute targets">
            <p role={list.isError ? "alert" : "status"}>{text}</p>
          </SettingItem>
        ),
      },
      add,
    ];
  }
  if (list.data.length === 0)
    return [
      {
        id: "target:none",
        title: "No compute targets",
        render: (category) => (
          <SettingItem
            key="none"
            category={category}
            title="No compute targets"
            description="Runs execute locally until a target is added."
          />
        ),
      },
      add,
    ];
  return [...list.data.map(targetEntry), add];
};
