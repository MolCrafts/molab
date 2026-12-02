import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";

import { PropertyList } from "@/app/components/entity";
import type { ExecutionDetailRenderProps } from "@/plugins/types";

const useLayoutStyles = makeStyles({
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

export const MolqExecutionDetail = ({ execution }: ExecutionDetailRenderProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const entries = Object.entries(execution.metadata).filter(
    ([key]) => key !== "scheduler_job_id" && key !== "backend",
  );

  if (entries.length === 0 && !execution.schedulerJobId) {
    return (
      <p className={layoutStyles.caption}>
        No molq submission metadata captured for this execution.
      </p>
    );
  }

  return (
    <PropertyList
      monoLabels
      entries={[
        ...(execution.schedulerJobId
          ? [{ label: "scheduler_job_id", value: execution.schedulerJobId }]
          : []),
        ...entries.map(([label, value]) => ({ label, value })),
      ]}
    />
  );
};
