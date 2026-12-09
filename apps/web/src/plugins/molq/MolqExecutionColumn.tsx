import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";

import type { ExecutionColumnRenderProps } from "@/plugins/types";

const useLayoutStyles = makeStyles({
  text: {
    color: "color-mix(in oklab, var(--colorNeutralForeground2) 60%, transparent)",
  },
  identifier: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  clusterText: {
    marginLeft: "4px",
    color: tokens.colorNeutralForeground2,
  },
});

const Empty = (): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return <span className={layoutStyles.text}>—</span>;
};

const Cluster = ({ execution }: ExecutionColumnRenderProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const cluster = execution.metadata.cluster_name;
  const scheduler = execution.metadata.scheduler;
  if (!cluster && !scheduler) return <Empty />;
  return (
    <span className={layoutStyles.identifier}>
      {cluster ?? "—"}
      {scheduler && <span className={layoutStyles.clusterText}>[{scheduler}]</span>}
    </span>
  );
};

const SchedulerJob = ({ execution }: ExecutionColumnRenderProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const id = execution.schedulerJobId ?? execution.metadata.scheduler_job_id;
  if (!id) return <Empty />;
  return <span className={layoutStyles.identifier}>{id}</span>;
};

export const MolqExecutionColumn = {
  Cluster,
  SchedulerJob,
};
