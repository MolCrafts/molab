/** Running now: each running run with how far it is and how long it has taken. */

import { Body1, Link, makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { Muted, ViewSection } from "@/app/components/entity/view";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { percentText } from "@/app/renderers/run/taskProgress";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { useRunningProgress } from "./useRunningProgress";

const useStyles = makeStyles({
  row: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr) auto auto",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalMNudge,
    minHeight: ui.row.table,
    maxWidth: ui.measure.text,
  },
  name: {
    display: "flex",
    alignItems: "baseline",
    columnGap: tokens.spacingHorizontalMNudge,
    minWidth: 0,
  },
  label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  number: {
    minWidth: ui.column.symbol,
    textAlign: "end",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
});

export const RunningNow = ({
  running,
  nameOf,
  whereOf,
  onOpenRun,
  onOpenAll,
}: {
  running: readonly RunFacts[];
  nameOf: (fact: RunFacts) => string;
  /** The run's experiment, on a scope that holds several. */
  whereOf?: (fact: RunFacts) => string;
  onOpenRun: (fact: RunFacts) => void;
  onOpenAll: () => void;
}): JSX.Element | null => {
  const styles = useStyles();
  const shown = running.slice(0, ui.list.regular);
  const progress = useRunningProgress(shown);
  if (running.length === 0) return null;
  return (
    <ViewSection
      title="Running now"
      controls={
        running.length > shown.length ? (
          <Link as="button" onClick={onOpenAll}>
            All {running.length}
          </Link>
        ) : (
          <Muted>{running.length}</Muted>
        )
      }
    >
      {shown.map((fact, index) => {
        const task = progress[index];
        const name = nameOf(fact);
        return (
          <div key={fact.id} className={styles.row}>
            <StatusIcon status={fact.status} />
            <span className={styles.name}>
              <Link
                as="button"
                appearance="subtle"
                className={styles.label}
                title={name}
                onClick={() => onOpenRun(fact)}
              >
                {name}
              </Link>
              {whereOf && <Muted>{whereOf(fact)}</Muted>}
            </span>
            <span className={styles.number} title={task?.task}>
              {task && <Body1>{percentText(task.fraction)}</Body1>}
            </span>
            <Muted className={styles.number}>{formatDuration(fact.seconds)}</Muted>
          </div>
        );
      })}
    </ViewSection>
  );
};
