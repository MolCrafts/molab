/**
 * An experiment's editor actions (Figma L03-2, decision 3): the state's one
 * primary action, then ⋯.
 *   runs need attention                → Resume n (one confirm listing them)
 *   nothing run, a space declared      → Sweep n
 *   otherwise                          → New run (secondary while runs are going)
 * ⋯ holds New run…, Sweep…, Compare all, Copy experiment id, Delete…
 */
import {
  Button,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Tooltip,
  tokens,
} from "@fluentui/react-components";

import { AddRegular, MoreHorizontalRegular, PlayRegular } from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import { usePermissions } from "@/app/auth";
import { declaredCellCount, experimentVerdict } from "@/app/renderers/experiment/experimentStory";
import { runLabel } from "@/app/runs/runTitle";
import { applyPlanned } from "@/app/runs/SelectionActions";
import { planSelection } from "@/app/runs/selectionVerbs";
import type { ExperimentSummary, RunSummary } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";

import { toast } from "@/components/ui/toast";

const useLayoutStyles = makeStyles({
  detail: {
    display: "block",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
  },
  experimentEditorActionsDetail: {
    display: "block",
  },
  identifier: {
    display: "block",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
  },
  icon: {
    width: "1rem",
    height: "1rem",
  },
  menuPopover: {
    width: "208px",
  },
  menuItem: {
    color: tokens.colorStatusDangerForeground1,
    "&:focus": {
      color: tokens.colorStatusDangerForeground1,
    },
  },
});

export interface ExperimentEditorActionsProps {
  experiment: ExperimentSummary;
  runs: readonly RunSummary[];
  onNewRun: () => void;
  onSweep: () => void;
  onCompareAll: (() => void) | null;
  onDelete: () => void;
  onChanged: () => void;
}

/** Listed in the Resume confirm before the rest are counted. */
const MAX_LISTED = 8;

export function ExperimentEditorActions({
  experiment,
  runs,
  onNewRun,
  onSweep,
  onCompareAll,
  onDelete,
  onChanged,
}: ExperimentEditorActionsProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const { writeDeniedReason } = usePermissions();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const canWrite = !writeDeniedReason;
  const verdict = experimentVerdict(runs);
  const cells = declaredCellCount(experiment.parameterSpace);
  const attentionRuns = runs.filter((run) => verdict.attention.includes(run.id));
  const resumable = planSelection(attentionRuns).resume;

  const resumeAll = async (): Promise<void> => {
    const listed = attentionRuns.slice(0, MAX_LISTED).map((run) => runLabel(run));
    const more = attentionRuns.length - listed.length;
    const ok = await confirm({
      title: `Resume ${resumable.length} ${resumable.length === 1 ? "run" : "runs"}?`,
      description: (
        <span className={layoutStyles.detail}>
          <span className={layoutStyles.experimentEditorActionsDetail}>
            Each resumes from its latest attempt, on the target it ran on.
          </span>
          <span className={layoutStyles.identifier}>
            {listed.join(" · ")}
            {more > 0 ? ` · +${more}` : ""}
          </span>
        </span>
      ),
      confirmLabel: `Resume ${resumable.length}`,
    });
    if (!ok) return;
    setBusy(true);
    await applyPlanned(resumable, `${resumable.length} resumed`);
    setBusy(false);
    onChanged();
  };

  return (
    <div className={layoutStyles.row}>
      {resumable.length > 0 ? (
        <Tooltip content={`Resume ${resumable.length}`} relationship="label">
          <Button
            size="small"
            appearance="subtle"
            disabled={!canWrite || busy}
            icon={<PlayRegular />}
            onClick={() => void resumeAll()}
          />
        </Tooltip>
      ) : (
        !runs.length &&
        cells > 0 && (
          <Tooltip content={`Sweep ${cells}`} relationship="label">
            <Button
              size="small"
              appearance="subtle"
              disabled={!canWrite}
              icon={<PlayRegular />}
              onClick={onSweep}
            />
          </Tooltip>
        )
      )}
      <Tooltip content="New run" relationship="label">
        <Button
          size="small"
          appearance="subtle"
          disabled={!canWrite}
          icon={<AddRegular />}
          onClick={onNewRun}
        />
      </Tooltip>
      <Menu>
        <Tooltip content="More actions" relationship="label">
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              size="small"
              aria-label="More actions"
              icon={<MoreHorizontalRegular className={layoutStyles.icon} />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover className={layoutStyles.menuPopover}>
          <MenuList>
            <MenuItem disabled={!canWrite} onClick={onNewRun}>
              New run…
            </MenuItem>
            <MenuItem disabled={!canWrite} onClick={onSweep}>
              Sweep…
            </MenuItem>
            {onCompareAll ? (
              <MenuItem disabled={runs.length === 0} onClick={onCompareAll}>
                Compare all runs
              </MenuItem>
            ) : null}
            <MenuDivider />
            <MenuItem
              onClick={() => {
                void navigator.clipboard.writeText(experiment.id);
                toast("Copied experiment id");
              }}
            >
              Copy experiment id
            </MenuItem>
            <MenuDivider />
            <MenuItem disabled={!canWrite} className={layoutStyles.menuItem} onClick={onDelete}>
              Delete…
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      {dialog}
    </div>
  );
}
