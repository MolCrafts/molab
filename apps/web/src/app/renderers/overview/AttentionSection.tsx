/** Needs attention: one line per kind of trouble, with what to do about it. */

import { Button } from "@fluentui/react-components";
import { CheckmarkRegular, OpenRegular, PlayRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { AttentionLine, BarGroup, IconAction, ViewSection } from "@/app/components/entity/view";
import type { RunFacts } from "@/app/renderers/experiment/runFacts";
import { useResolveRuns } from "@/app/runs/useResolveRuns";
import { type AttentionStatus, attentionGroups } from "./scopeOverview";

const WHAT: Record<AttentionStatus, { one: string; many: string }> = {
  failed: { one: "ended with an error", many: "ended with an error" },
  interrupted: { one: "lost its process", many: "lost their process" },
  stopped: {
    one: "hit the step limit before the goal",
    many: "hit the step limit before the goal",
  },
};

export const AttentionSection = ({
  facts,
  where,
  writeDeniedReason,
  onShow,
  onResume,
  onChanged,
}: {
  facts: readonly RunFacts[];
  /** Where the runs of a line are: their experiments, on a project. */
  where?: (facts: readonly RunFacts[]) => string;
  writeDeniedReason?: string | null;
  onShow: (status: AttentionStatus, facts: readonly RunFacts[]) => void;
  /** Resume one run; several open in Runs, where each is resumed or left. */
  onResume: (fact: RunFacts) => void;
  onChanged: () => void;
}): JSX.Element | null => {
  const resolve = useResolveRuns(onChanged);
  const groups = attentionGroups(facts);
  if (groups.length === 0) return null;
  return (
    <ViewSection title="Needs attention">
      {groups.map(({ status, facts: members }) => {
        const [only] = members;
        const resumable = members.length === 1 && status !== "failed";
        return (
          <AttentionLine
            key={status}
            status={status}
            count={members.length}
            what={WHAT[status][members.length === 1 ? "one" : "many"]}
            where={where?.(members)}
            action={
              <BarGroup>
                {resumable && only ? (
                  <Button
                    size="small"
                    icon={<PlayRegular />}
                    disabled={Boolean(writeDeniedReason)}
                    onClick={() => onResume(only)}
                  >
                    Resume
                  </Button>
                ) : (
                  <Button
                    size="small"
                    appearance="subtle"
                    icon={<OpenRegular />}
                    onClick={() => onShow(status, members)}
                  >
                    Show
                  </Button>
                )}
                {status !== "stopped" && (
                  <IconAction
                    label="Mark resolved"
                    icon={CheckmarkRegular}
                    disabled={Boolean(writeDeniedReason) || resolve.isPending}
                    onClick={() => resolve.mutate({ runs: members.map((fact) => fact.run) })}
                  />
                )}
              </BarGroup>
            }
          />
        );
      })}
    </ViewSection>
  );
};
