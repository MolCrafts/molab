/**
 * Settings › History (L11): three settings — Record (commit what changed),
 * Backup (push to a git remote), and Recorded facts (by day, newest first,
 * attempts named by their run title).
 */
import { Button, Input, makeStyles, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { apiErrorMessage } from "@/api/errors";
import { historyApi } from "@/api/history";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { withRunTitles } from "@/app/runs/runTitle";
import type { SettingEntry } from "@/app/settings/settingsModel";
import { SettingActions, SettingItem } from "@/components/settings";
import { toast } from "@/components/ui/toast";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatDateTime } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { groupFactsByDay } from "./historyFacts";

const useLayoutStyles = makeStyles({
  gitRemote: {
    width: ui.measure.tile,
    fontFamily: tokens.fontFamilyMonospace,
    [ui.media.compact]: {
      width: "100%",
    },
  },
  recordedFactsCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  column: {
    display: "flex",
    flexDirection: "column",
  },
  recordedFactsCaption2: {
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  li: {
    display: "flex",
    height: ui.row.small,
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  detail: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
  },
  label: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  identifier: {
    flex: "none",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    [ui.media.compact]: {
      display: "none",
    },
  },
  time: {
    width: ui.row.spacious,
    flex: "none",
    textAlign: "right",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  button: {
    marginTop: tokens.spacingVerticalS,
  },
});

const historyKey = ["workspace-history"] as const;
/** Facts shown before "Show N more". */
const FIRST_PAGE = ui.list.initial;

const Record = ({ category }: { category?: string }): JSX.Element => {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const commit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await historyApi.sync();
      toast.success(result.commit ? "History committed" : "Nothing to commit");
      await queryClient.invalidateQueries({ queryKey: historyKey });
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not commit the history."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingItem
      id="history-record"
      category={category}
      title="Record"
      description="Commit what changed since the last fact."
    >
      <SettingActions>
        <Button disabled={busy} onClick={() => void commit()} appearance="secondary" size="small">
          {busy ? "Committing…" : "Commit pending changes"}
        </Button>
      </SettingActions>
      {error ? <ErrorBar sentence="Could not record workspace changes." detail={error} /> : null}
    </SettingItem>
  );
};

const Backup = ({ category }: { category?: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [remote, setRemote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const push = async (): Promise<void> => {
    const target = remote.trim();
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await historyApi.push(target);
      toast.success("History pushed");
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not push the history."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingItem
      id="history-backup"
      category={category}
      title="Backup"
      description="Push the history to a git remote."
    >
      <SettingActions>
        <Input
          appearance="underline"
          value={remote}
          aria-label="Git remote"
          placeholder="git@host:lab.git"
          className={layoutStyles.gitRemote}
          onChange={(event) => setRemote(event.target.value)}
        />
        <Button
          disabled={busy || remote.trim() === ""}
          onClick={() => void push()}
          appearance="secondary"
          size="small"
        >
          {busy ? "Pushing…" : "Push"}
        </Button>
      </SettingActions>
      {error ? <ErrorBar sentence="Could not back up the workspace." detail={error} /> : null}
    </SettingItem>
  );
};

const RecordedFacts = ({ category }: { category?: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const history = useQuery({ queryKey: historyKey, queryFn: () => historyApi.list() });
  const inventory = useScopeRuns({}, true);
  const runs = useMemo(() => withRunTitles(inventory.rows), [inventory.rows]);
  const [showAll, setShowAll] = useState(false);
  const facts = history.data ?? [];
  const shown = showAll
    ? facts
    : [...facts].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, FIRST_PAGE);
  const days = useMemo(() => groupFactsByDay(shown, runs), [shown, runs]);
  const hidden = facts.length - shown.length;
  return (
    <SettingItem
      id="history-facts"
      category={category}
      title="Recorded facts"
      description={history.data ? `${facts.length} facts, newest first.` : undefined}
    >
      {history.isPending ? (
        <WorkbenchOperationState kind="loading" density="compact" title="Loading history…" />
      ) : history.isError ? (
        <ErrorBar
          sentence="Could not load history."
          detail={apiErrorMessage(history.error, "History is unavailable.")}
        />
      ) : facts.length === 0 ? (
        <p className={layoutStyles.recordedFactsCaption}>No recorded facts.</p>
      ) : (
        <div className={layoutStyles.column}>
          {days.map((day) => (
            <div key={day.label} className={layoutStyles.column}>
              <p className={layoutStyles.recordedFactsCaption2}>{day.label}</p>
              <ul className={layoutStyles.column}>
                {day.facts.map((item) => (
                  <li key={item.key} className={layoutStyles.li}>
                    {item.status ? (
                      <StatusIcon status={item.status} />
                    ) : (
                      <span className={layoutStyles.detail} />
                    )}
                    <span className={layoutStyles.label} title={item.title}>
                      {item.title}
                    </span>
                    <span className={layoutStyles.identifier}>{item.event}</span>
                    <time
                      dateTime={item.occurredAt}
                      title={formatDateTime(item.occurredAt)}
                      className={layoutStyles.time}
                    >
                      {new Date(item.occurredAt).toLocaleTimeString(undefined, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {hidden > 0 ? (
            <SettingActions>
              <Button
                className={layoutStyles.button}
                onClick={() => setShowAll(true)}
                appearance="secondary"
                size="small"
              >
                Show {hidden} more
              </Button>
            </SettingActions>
          ) : null}
        </div>
      )}
    </SettingItem>
  );
};

export const HISTORY_ENTRIES: readonly SettingEntry[] = [
  {
    id: "history-record",
    title: "Record",
    description: "Commit what changed since the last fact.",
    keywords: ["commit", "git", "sync"],
    render: (category) => <Record key="record" category={category} />,
  },
  {
    id: "history-backup",
    title: "Backup",
    description: "Push the history to a git remote.",
    keywords: ["push", "git", "remote"],
    render: (category) => <Backup key="backup" category={category} />,
  },
  {
    id: "history-facts",
    title: "Recorded facts",
    description: "Every recorded fact, newest first.",
    keywords: ["log", "history", "provenance"],
    render: (category) => <RecordedFacts key="facts" category={category} />,
  },
];
