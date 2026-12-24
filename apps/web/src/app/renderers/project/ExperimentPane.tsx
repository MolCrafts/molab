/** The selected experiment under the table: what it varies, what needs a person, what it found. */

import { Button, Link, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import {
  AddRegular,
  FlowRegular,
  OpenRegular,
  OptionsRegular,
  PinRegular,
  PlayRegular,
  TimerRegular,
} from "@fluentui/react-icons";
import { type JSX, useMemo } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { DetailPane, Fact, FactList, Muted, PaneSection } from "@/app/components/entity/view";
import { type ParameterKey, parameterText } from "@/app/renderers/experiment/experimentParamsModel";
import { type AttentionStatus, attentionGroups } from "@/app/renderers/overview/scopeOverview";
import type { ExperimentRow } from "@/app/renderers/project/projectExperimentsModel";
import { runFailureReason } from "@/app/runs/projections";
import { canResume } from "@/app/runs/runLifecycle";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { experimentWorkflowLabel } from "@/app/state/api";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDuration } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { knowledgeClassOf } from "@/plugins/knowledge/knowledgeClass";
import { knowledgeClassIcon } from "@/plugins/knowledge/knowledgeClassIcon";

const useStyles = makeStyles({
  line: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minWidth: 0,
    minHeight: ui.row.medium,
  },
  action: { flexShrink: 0 },
  clip: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // The run's name keeps its width before the reason does.
  reason: { flexShrink: 1000 },
  grow: { flexGrow: 1 },
  icon: { flexShrink: 0, fontSize: ui.glyph.large, color: tokens.colorNeutralForeground3 },
});

const MAX_LISTED = 3;

/** What happened, when the attempt recorded no message. */
const REASON: Record<AttentionStatus, string> = {
  failed: "Ended with an error",
  interrupted: "Lost its process",
  stopped: "Reached the step limit",
};

/** "temperature 0.7 – 2.4, 10 values"; "mode a, b, c". */
const rangeOf = ({ key, values }: ParameterKey): string => {
  if (values.length <= MAX_LISTED) return `${key} ${values.map((value) => value.text).join(", ")}`;
  return values.every(({ value }) => typeof value === "number")
    ? `${key} ${values[0]?.text} – ${values.at(-1)?.text}, ${values.length} values`
    : `${key}, ${values.length} values`;
};

export interface ExperimentPaneProps {
  row: ExperimentRow;
  writeDeniedReason?: string | null;
  onOpen: () => void;
  onOpenWorkflow: () => void;
  onNewRun: () => void;
  onOpenRun: (run: WorkspaceRunRow) => void;
  onResumeRun: (run: WorkspaceRunRow) => void;
  onOpenDoc: (relPath: string) => void;
  onClose: () => void;
}

const DocLine = ({
  doc,
  onOpen,
}: {
  doc: NoteSummary;
  onOpen: (relPath: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const Icon = knowledgeClassIcon(knowledgeClassOf(doc));
  return (
    <div className={styles.line}>
      <Icon aria-label={doc.cls} className={styles.icon} />
      <Link as="button" className={styles.clip} onClick={() => onOpen(doc.relPath)}>
        {doc.title || doc.name}
      </Link>
      <span className={styles.grow} />
      <Muted>{doc.status ?? doc.verdict ?? ""}</Muted>
    </div>
  );
};

export const ExperimentPane = ({
  row,
  writeDeniedReason,
  onOpen,
  onOpenWorkflow,
  onNewRun,
  onOpenRun,
  onResumeRun,
  onOpenDoc,
  onClose,
}: ExperimentPaneProps): JSX.Element => {
  const styles = useStyles();
  const { experiment, varies, fixed, docs } = row;
  const attention = useMemo(
    () =>
      attentionGroups(row.facts).flatMap(({ status, facts }) =>
        facts.flatMap((fact) => {
          const run = row.rows.find((candidate) => candidate.id === fact.id);
          return run ? [{ run, status, reason: runFailureReason(run) ?? REASON[status] }] : [];
        }),
      ),
    [row],
  );
  const fixedText = fixed.map(({ key, values }) => `${key} ${parameterText(values[0]?.value)}`);
  return (
    <DetailPane
      title={experiment.name}
      aside={experiment.summary && <Muted className={styles.clip}>{experiment.summary}</Muted>}
      height={ui.bottomPane.short}
      columns={`${ui.pane.initial} minmax(0, 1fr) minmax(0, 1fr)`}
      actions={
        <>
          <Button size="small" appearance="subtle" icon={<OpenRegular />} onClick={onOpen}>
            Open
          </Button>
          <Button
            size="small"
            appearance="subtle"
            icon={<AddRegular />}
            disabled={Boolean(writeDeniedReason)}
            title={writeDeniedReason ?? undefined}
            onClick={onNewRun}
          >
            New run
          </Button>
        </>
      }
      onClose={onClose}
    >
      <FactList>
        {varies.slice(0, MAX_LISTED).map((entry) => (
          <Fact key={entry.key} icon={OptionsRegular} label="Varies">
            {rangeOf(entry)}
          </Fact>
        ))}
        <Fact icon={PinRegular} label="The same in every run">
          {fixedText.length > 0 && <span title={fixedText.join("\n")}>{fixedText.join(", ")}</span>}
        </Fact>
        <Fact icon={FlowRegular} label="Workflow">
          {experimentWorkflowLabel(experiment) && (
            <Link as="button" onClick={onOpenWorkflow}>
              {experimentWorkflowLabel(experiment)}
            </Link>
          )}
        </Fact>
        <Fact icon={TimerRegular} label="Compute time">
          {formatDuration(row.computeSeconds)}
        </Fact>
      </FactList>
      <PaneSection title="Needs attention">
        {attention.length === 0 && <Muted>Nothing</Muted>}
        {attention.map((item) => (
          <div key={item.run.id} className={styles.line}>
            <StatusIcon status={item.status} />
            <Link
              as="button"
              className={styles.clip}
              title={runLabel(item.run)}
              onClick={() => onOpenRun(item.run)}
            >
              {runLabel(item.run)}
            </Link>
            <Muted className={mergeClasses(styles.clip, styles.reason)} title={item.reason}>
              {item.reason}
            </Muted>
            <span className={styles.grow} />
            {canResume(item.status) && (
              <Button
                size="small"
                className={styles.action}
                icon={<PlayRegular />}
                disabled={Boolean(writeDeniedReason)}
                onClick={() => onResumeRun(item.run)}
              >
                Resume
              </Button>
            )}
          </div>
        ))}
      </PaneSection>
      <PaneSection title="Knowledge">
        {docs.length === 0 && <Muted>No documents yet</Muted>}
        {docs.map((doc) => (
          <DocLine key={doc.relPath} doc={doc} onOpen={onOpenDoc} />
        ))}
      </PaneSection>
    </DetailPane>
  );
};
