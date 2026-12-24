/** The attempt a run view shows, picked in that view's toolbar. */

import type { JSX } from "react";
import { BarPick } from "@/app/components/entity/view";
import type { ExecutionRecordSummary } from "@/app/types";

export const AttemptPicker = ({
  history,
  selected,
  onSelect,
}: {
  history: readonly ExecutionRecordSummary[];
  selected: string | null;
  onSelect: (executionId: string) => void;
}): JSX.Element | null => {
  const current = history.find((item) => item.executionId === selected) ?? history.at(-1);
  if (!current) return null;
  return (
    <BarPick
      label="Attempt"
      value={current.executionId}
      options={[...history]
        .reverse()
        .map(({ executionId }) => ({ value: executionId, label: executionId }))}
      onChange={onSelect}
    />
  );
};
