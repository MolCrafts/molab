/**
 * The selection bar of a runs list (Figma L03-5): Compare first, then only the
 * verbs that apply to some of the selected runs, each with how many it touches
 * (“Resume 1”), then clear. Each verb sends one request per run; a new attempt
 * goes to the target its based-on attempt ran on.
 */
import { Button, makeStyles, Tooltip, tokens } from "@fluentui/react-components";

import { DismissRegular } from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import { runsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import type { ExecutionAttemptCreateRequest } from "@/api/generated/models/ExecutionAttemptCreateRequest";
import type { RunSummary } from "@/app/types";

import { toast } from "@/components/ui/toast";

import { type PlannedAttempt, planSelection, type SelectionMode } from "./selectionVerbs";

const useLayoutStyles = makeStyles({
  text: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightMedium,
    color: tokens.colorNeutralForeground1,
  },
  detail: {
    flex: "1",
  },
  selectionActionsDetail: {
    marginInline: "4px",
    height: "16px",
    width: "1px",
    backgroundColor: tokens.colorNeutralStroke2,
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
});

export interface SelectionActionsProps {
  runs: readonly RunSummary[];
  compareDisabledReason: string | null;
  onCompare: () => void;
  onClear: () => void;
  onChanged: () => void;
}

const applyOne = async (item: PlannedAttempt): Promise<void> => {
  if (item.mode === "cancel") {
    if (!item.executionId) return;
    await runsApi.cancelExecution(item.projectId, item.experimentId, item.runId, item.executionId);
    return;
  }
  await runsApi.createExecution(item.projectId, item.experimentId, item.runId, {
    mode: item.mode as ExecutionAttemptCreateRequest.mode,
    ...(item.executionId ? { basedOnExecutionId: item.executionId } : {}),
    ...(item.target ? { target: item.target } : {}),
  });
};

/** Apply one verb to every planned run; one notification says how it went. */
export const applyPlanned = async (
  items: readonly PlannedAttempt[],
  done: string,
): Promise<void> => {
  const failures: string[] = [];
  for (const item of items) {
    try {
      await applyOne(item);
    } catch (err) {
      failures.push(`${item.runId}: ${apiErrorMessage(err, "failed")}`);
    }
  }
  if (failures.length > 0) {
    toast.error(`${failures.length} of ${items.length} operations failed.`, failures.join("\n"));
  } else {
    toast.success(done);
  }
};

const VERBS: readonly {
  key: "start" | "resume" | "rerun" | "cancel";
  label: string;
  mode: SelectionMode;
  past: string;
}[] = [
  { key: "resume", label: "Resume", mode: "resume", past: "resumed" },
  { key: "start", label: "Start", mode: "initial", past: "started" },
  { key: "rerun", label: "Rerun", mode: "rerun", past: "rerun" },
  { key: "cancel", label: "Cancel", mode: "cancel", past: "cancelled" },
];

export const SelectionActions = ({
  runs,
  compareDisabledReason,
  onCompare,
  onClear,
  onChanged,
}: SelectionActionsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const plan = planSelection(runs);
  const [busy, setBusy] = useState<SelectionMode | null>(null);
  const run = async (key: (typeof VERBS)[number]): Promise<void> => {
    setBusy(key.mode);
    await applyPlanned(plan[key.key], `${plan[key.key].length} ${key.past}`);
    setBusy(null);
    onChanged();
  };
  return (
    <>
      <span className={layoutStyles.text}>{runs.length} selected</span>
      <span className={layoutStyles.detail} />
      <Button
        disabled={runs.length < 1 || compareDisabledReason !== null}
        title={compareDisabledReason ?? undefined}
        onClick={onCompare}
        appearance="primary"
      >
        Compare
      </Button>
      {VERBS.filter((verb) => plan[verb.key].length > 0).map((verb) => (
        <Button
          key={verb.key}
          disabled={busy !== null}
          onClick={() => void run(verb)}
          appearance="secondary"
        >
          {verb.label} {plan[verb.key].length}
        </Button>
      ))}
      <span aria-hidden className={layoutStyles.selectionActionsDetail} />
      <Tooltip content="Clear selection" relationship="label">
        <Button
          onClick={onClear}
          appearance="subtle"
          size="small"
          aria-label="Clear selection"
          icon={<DismissRegular aria-hidden className={layoutStyles.icon} />}
        />
      </Tooltip>
    </>
  );
};
