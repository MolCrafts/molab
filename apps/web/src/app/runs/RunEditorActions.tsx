/**
 * A run's editor actions (Figma L04, decision 3): the state's one primary
 * action at the right of the editor tab row, then ⋯.
 *   failed · interrupted · cancelled → Resume (New attempt, Resume chosen)
 *   queued · running · finalizing    → Stop eNN
 *   succeeded                        → Compare (pin to the compare set)
 *   not started                      → Start
 * ⋯ holds New attempt…, Rerun from scratch, Harvest…, Export, Compare with…,
 * Copy run id, Copy definition hash. ⌥R New attempt · ⌥⇧R Rerun from scratch.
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
} from "@fluentui/react-components";
import {
  BranchCompareRegular,
  LinkRegular,
  MoreHorizontalRegular,
  PlayRegular,
  StopRegular,
} from "@fluentui/react-icons";
import { type JSX, useEffect, useState } from "react";
import { useHref, useNavigate, useSearchParams } from "react-router-dom";
import { runsApi } from "@/api";
import { usePermissions } from "@/app/auth";
import { itemKey } from "@/app/compare/types";
import { useCompareSet } from "@/app/compare/useCompareSet";
import { HarvestDialog } from "@/app/components/HarvestDialog";
import { runPath } from "@/app/entities/paths";
import { NewAttemptDialog, type NewAttemptRequest } from "@/app/runs/NewAttemptDialog";
import { canCancel, canHarvest, canResume } from "@/app/runs/runLifecycle";
import { useIsActiveEditor } from "@/app/shell/activeEditor";
import { shortcut } from "@/app/shell/keys";
import { ShortcutHint } from "@/app/shell/ShortcutHint";
import { normalizeStatus } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";

import { toast } from "@/components/ui/toast";

const useLayoutStyles = makeStyles({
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
    width: "240px",
  },
});

type CompareEntry = Parameters<ReturnType<typeof useCompareSet>["add"]>[0];

export interface RunEditorActionsProps {
  run: RunSummary;
  /** The attempt the page shows: the default base of a new attempt. */
  pageExecutionId: string | null;
  /** This run as a compare-set entry; null when it cannot be compared here. */
  compareEntry: CompareEntry | null;
  /** Stop one active attempt (confirms first). */
  onStop: (execution: ExecutionRecordSummary) => void;
  /** A new attempt was created: the page follows it. */
  onCreated: (executionId: string) => void;
  onOpenLogs: () => void;
  onHarvested: (path: string) => void;
  /** An outside request to open New attempt (a Preview's Resume, `?new=resume`). */
  request: NewAttemptRequest | null;
  onRequestHandled: () => void;
}

/** ⌥ + key, without ⌘ / Ctrl, outside a text field. */
const altKey = (event: KeyboardEvent, key: string, shift = false): boolean => {
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, textarea, [contenteditable='true']")) return false;
  return (
    event.altKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    event.shiftKey === shift &&
    event.code === `Key${key}`
  );
};

export function RunEditorActions({
  run,
  pageExecutionId,
  compareEntry,
  onStop,
  onCreated,
  onOpenLogs,
  onHarvested,
  request,
  onRequestHandled,
}: RunEditorActionsProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const { writeDeniedReason } = usePermissions();
  const compare = useCompareSet();
  const navigate = useNavigate();
  // The page's own link: the attempt it shows when the URL names one.
  const [searchParams] = useSearchParams();
  const runHref = useHref(
    runPath(run.projectId, run.experimentId, run.id, undefined, {
      attempt: searchParams.has("attempt") ? pageExecutionId : null,
    }),
  );
  const copyLink = async (): Promise<void> => {
    const url = new URL(runHref, window.location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Run link copied");
    } catch {
      window.prompt("Copy this run link", url);
    }
  };
  const [dialog, setDialog] = useState<NewAttemptRequest | null>(null);
  const [harvesting, setHarvesting] = useState(false);
  const history = run.executionHistory;
  const latest = history.at(-1) ?? null;
  const status = latest ? normalizeStatus(latest.status) : "pending";
  const active = [...history].reverse().find((execution) => canCancel(execution.status)) ?? null;
  const pinned = compareEntry ? compare.has(itemKey(compareEntry.ref)) : false;
  const canWrite = !writeDeniedReason;

  const openDialog = (next: NewAttemptRequest): void => {
    if (canWrite) setDialog(next);
  };

  useEffect(() => {
    if (!request) return;
    onRequestHandled();
    if (canWrite && !dialog) setDialog(request);
  }, [request, onRequestHandled, canWrite, dialog]);

  const activeEditor = useIsActiveEditor();
  useEffect(() => {
    if (!activeEditor) return;
    const onKey = (event: KeyboardEvent): void => {
      if (altKey(event, "R", true)) {
        event.preventDefault();
        openDialog({ mode: "rerun", bypassCache: true });
      } else if (altKey(event, "R")) {
        event.preventDefault();
        openDialog({ mode: canResume(latest?.status ?? "") ? "resume" : "rerun" });
      } else if (altKey(event, "L")) {
        event.preventDefault();
        onOpenLogs();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const toggleCompare = (): void => {
    if (!compareEntry) return;
    if (pinned) compare.remove(itemKey(compareEntry.ref));
    else compare.add(compareEntry);
  };

  const primary =
    status === "pending" ? (
      <Tooltip content="Start" relationship="label">
        <Button
          icon={<PlayRegular />}
          disabled={!canWrite}
          onClick={() => openDialog({ mode: "initial" })}
          appearance="subtle"
          size="small"
        />
      </Tooltip>
    ) : active ? (
      <Tooltip content={`Stop ${active.executionId}`} relationship="label">
        <Button
          icon={<StopRegular />}
          disabled={!canWrite}
          onClick={() => onStop(active)}
          appearance="subtle"
          size="small"
        />
      </Tooltip>
    ) : canResume(status) ? (
      <Tooltip content={`Resume (${shortcut("alt+r")})`} relationship="label">
        <Button
          icon={<PlayRegular />}
          disabled={!canWrite}
          onClick={() => openDialog({ mode: "resume" })}
          appearance="subtle"
          size="small"
        />
      </Tooltip>
    ) : status === "succeeded" && compareEntry ? (
      <Tooltip content={pinned ? "Unpin" : "Compare"} relationship="label">
        <Button
          icon={<BranchCompareRegular />}
          aria-pressed={pinned}
          onClick={toggleCompare}
          appearance="subtle"
          size="small"
        />
      </Tooltip>
    ) : null;

  return (
    <div className={layoutStyles.row}>
      <Tooltip content="Copy run link" relationship="label">
        <Button
          appearance="subtle"
          size="small"
          icon={<LinkRegular />}
          onClick={() => void copyLink()}
        />
      </Tooltip>
      {primary}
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
            <MenuItem
              disabled={!canWrite}
              onClick={() => openDialog({ mode: canResume(status) ? "resume" : "rerun" })}
            >
              New attempt…
              <ShortcutHint shortcut={shortcut("alt+r")} />
            </MenuItem>
            <MenuItem
              disabled={!canWrite || history.length === 0}
              onClick={() => openDialog({ mode: "rerun", bypassCache: true })}
            >
              Rerun from scratch…
              <ShortcutHint shortcut={shortcut("alt+shift+r")} />
            </MenuItem>
            {canHarvest(status) ? (
              <MenuItem disabled={!canWrite} onClick={() => setHarvesting(true)}>
                Harvest…
              </MenuItem>
            ) : null}
            <MenuDivider />
            {compareEntry ? (
              <MenuItem
                onClick={() => {
                  if (!pinned) compare.add(compareEntry);
                  navigate("/compare");
                }}
              >
                Compare with…
              </MenuItem>
            ) : null}
            <MenuItem>
              <a href={runsApi.exportUrl(run.projectId, run.experimentId, run.id)} download>
                Export
              </a>
            </MenuItem>
            <MenuDivider />
            <MenuItem
              onClick={() => {
                void navigator.clipboard.writeText(run.id);
                toast("Copied run id");
              }}
            >
              Copy run id
            </MenuItem>
            {run.definitionHash ? (
              <MenuItem
                onClick={() => {
                  void navigator.clipboard.writeText(run.definitionHash);
                  toast("Copied definition hash");
                }}
              >
                Copy definition hash
              </MenuItem>
            ) : null}
          </MenuList>
        </MenuPopover>
      </Menu>

      <NewAttemptDialog
        run={run}
        open={dialog !== null}
        onOpenChange={(next) => {
          if (!next) setDialog(null);
        }}
        request={dialog}
        pageExecutionId={pageExecutionId}
        onCreated={({ id, target }) => {
          toast.success(`Attempt ${id} created and queued on ${target}.`, {
            action: { label: "Open logs", onClick: onOpenLogs },
          });
          onCreated(id);
        }}
      />
      {harvesting ? (
        <HarvestDialog
          projectId={run.projectId}
          experimentId={run.experimentId}
          runId={run.id}
          trigger={null}
          open
          onOpenChange={setHarvesting}
          onHarvested={(path) => {
            setHarvesting(false);
            onHarvested(path);
          }}
        />
      ) : null}
    </div>
  );
}
