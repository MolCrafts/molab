/** Status filters of a toolbar: a glyph and a count per status, each a toggle. */

import { ToggleButton, Tooltip } from "@fluentui/react-components";
import type { JSX } from "react";
import { BarGroup, type StatusCount } from "@/app/components/entity/view";
import { statusWord } from "@/app/status/vocabulary";
import { StatusIcon } from "@/components/workbench/StatusBadge";

export const StatusToggles = ({
  counts,
  picked,
  onChange,
}: {
  counts: readonly StatusCount[];
  picked: readonly string[];
  onChange: (picked: string[]) => void;
}): JSX.Element => (
  <BarGroup>
    {counts.map(({ status, count }) => {
      const checked = picked.includes(status);
      return (
        <Tooltip key={status} content={`${statusWord(status)}, ${count}`} relationship="label">
          <ToggleButton
            size="small"
            appearance="subtle"
            checked={checked}
            icon={<StatusIcon status={status} />}
            onClick={() =>
              onChange(checked ? picked.filter((item) => item !== status) : [...picked, status])
            }
          >
            {String(count)}
          </ToggleButton>
        </Tooltip>
      );
    })}
  </BarGroup>
);
