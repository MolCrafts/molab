/** Runs by status as glyphs with counts, "⚠ 1  ◎ 5  ⊗ 1", in canonical order. */
import { mergeClasses } from "@fluentui/react-components";
import type { JSX } from "react";
import { useExperimentLayout } from "@/app/renderers/experiment/experimentLayout";
import type { OutcomeSegment } from "@/app/renderers/experiment/experimentOverviewModel";
import { StatusIcon } from "@/components/workbench/StatusBadge";

export const StatusCounts = ({
  segments,
  className,
}: {
  segments: readonly OutcomeSegment[];
  className?: string;
}): JSX.Element => {
  const layout = useExperimentLayout();
  return (
    <span className={mergeClasses(layout.glyphs, className)}>
      {segments.map((segment) => (
        <span key={segment.status} className={layout.glyphCount}>
          <StatusIcon status={segment.status} count={segment.count} />
          {segment.count}
        </span>
      ))}
    </span>
  );
};
