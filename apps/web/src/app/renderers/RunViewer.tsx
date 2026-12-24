import { Button, Link, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import {
  ArrowClockwiseRegular,
  ArrowExpandRegular,
  DismissRegular,
  OpenRegular,
  PlayRegular,
  StopFilled,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQueryClient } from "@tanstack/react-query";
import { type JSX, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { usePermissions } from "@/app/auth";
import { EntityPage } from "@/app/components/entity";
import { buildTrail } from "@/app/entities/breadcrumbTrail";
import { experimentPath } from "@/app/entities/paths";
import { ResumeDialog } from "@/app/renderers/run/ResumeDialog";
import { AttemptPicker } from "@/app/renderers/run/RunAttemptList";
import { RunAttempts } from "@/app/renderers/run/RunAttempts";
import { type FilesFocus, RunFiles } from "@/app/renderers/run/RunFiles";
import { RunMetrics } from "@/app/renderers/run/RunMetrics";
import { RunOverview } from "@/app/renderers/run/RunOverview";
import { RunParams } from "@/app/renderers/run/RunParams";
import { RunPluginView } from "@/app/renderers/run/RunPluginView";
import { RunWorkflow } from "@/app/renderers/run/RunWorkflow";
import { metricFacts, rerunNote } from "@/app/renderers/run/runOps";
import { runTabOf } from "@/app/renderers/run/runTabs";
import { useAttemptMetrics } from "@/app/renderers/run/useAttemptMetrics";
import { type RunRendererProps, useRunViewer } from "@/app/renderers/useRunViewer";
import { RunEditorActions } from "@/app/runs/RunEditorActions";
import { canCancel, canResume } from "@/app/runs/runLifecycle";
import { runLabel } from "@/app/runs/runTitle";
import { confirmAndStopExecution } from "@/app/runs/stopExecution";
import { SETTINGS_ROOT } from "@/app/settings/settingsModel";
import { attemptStatus } from "@/app/status/vocabulary";
import type { ExecutionRecordSummary, RunSummary } from "@/app/types";
import { useConfirm } from "@/components/ConfirmDialog";
import { AttemptControl, CompactRun } from "@/components/run/RunOutputView";
import { StatusBadge, StatusIcon } from "@/components/workbench/StatusBadge";
import { listRunViewContributions, useContributionGeneration } from "@/lib/contribution-runtime";
import { embedded, workbenchUrl } from "@/lib/mount";
import { usePluginPreferencesGeneration } from "@/lib/plugin-preferences";
import { ui } from "@/lib/ui-tokens";
import { knowledgeKeys } from "@/plugins/knowledge/queries";

const useStyles = makeStyles({
  page: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    minWidth: 0,
    minHeight: 0,
    flex: "1",
  },
  embedded: { height: ui.viewport.height },
  header: {
    display: "grid",
    gap: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalS,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
  name: {
    minWidth: 0,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: tokens.fontSizeBase400,
    color: tokens.colorNeutralForeground1,
  },
  grow: { flex: 1, minWidth: 0 },
});

/** The narrow page's header (a side panel, an embed): the run, its experiment, its attempt. */
const CompactHeader = ({
  run,
  attempt,
  experiment,
  picker,
}: {
  run: RunSummary;
  attempt: ExecutionRecordSummary | null;
  experiment?: string;
  picker: JSX.Element;
}): JSX.Element => {
  const styles = useStyles();
  const location = useLocation();
  const send = (type: string) =>
    window.parent.postMessage({ type, search: location.search }, window.location.origin);
  const side = embedded && window.parent !== window && window.name === "molab-side";
  return (
    <header className={styles.header}>
      <div className={styles.row}>
        <StatusIcon status={attemptStatus(attempt)} />
        <strong className={styles.name} title={runLabel(run)}>
          {runLabel(run)}
        </strong>
        <span className={styles.grow} />
        {side && (
          <Tooltip content="Expand" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<ArrowExpandRegular />}
              onClick={() => send("molab.expand")}
            />
          </Tooltip>
        )}
        {embedded && (
          <Tooltip content="Open in molab" relationship="label">
            <Button
              as="a"
              appearance="subtle"
              size="small"
              icon={<OpenRegular />}
              href={workbenchUrl(location.pathname + location.search)}
              target="_blank"
              rel="noopener"
            />
          </Tooltip>
        )}
        {side && (
          <Tooltip content="Close" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<DismissRegular />}
              onClick={() => send("molab.close")}
            />
          </Tooltip>
        )}
      </div>
      <div className={styles.row}>
        {experiment ? (
          <Link
            href={workbenchUrl(experimentPath(run.projectId, run.experimentId))}
            target="_blank"
            rel="noopener"
          >
            {experiment}
          </Link>
        ) : null}
        <span className={styles.grow} />
        {picker}
      </div>
    </header>
  );
};

export const RunViewer = (props: RunRendererProps): JSX.Element => {
  const ref = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState<boolean>();
  const styles = useStyles();
  useEffect(() => {
    const page = ref.current;
    if (!page) return;
    const observer = new ResizeObserver(([entry]) =>
      setCompact(entry.contentRect.width < ui.viewportPx.compact),
    );
    observer.observe(page);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={embedded ? styles.embedded : styles.page}>
      {compact !== undefined && (
        <CompactRun.Provider value={compact}>
          <RunPage {...props} compact={compact} />
        </CompactRun.Provider>
      )}
    </div>
  );
};

function RunPage(props: RunRendererProps & { compact: boolean }) {
  const { compact } = props;
  const {
    run,
    experiment,
    activeTab,
    setActiveTab,
    selectedExecutionId,
    setSelectedExecutionId,
    logLine,
    setSelection,
  } = useRunViewer(props);
  useEffect(() => {
    if (embedded && run && experiment)
      window.parent.postMessage(
        { type: "molab.title", title: `${runLabel(run)} · ${experiment.name}` },
        window.location.origin,
      );
  }, [run, experiment]);
  const { writeDeniedReason } = usePermissions();
  const canWrite = !writeDeniedReason;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { confirm, dialog: confirmDialog } = useConfirm();

  // `?new=resume` (a Preview's Resume) opens Resume; `?new=initial` opens New attempt.
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get("new");
  const createRequest = mode === "initial" || mode === "rerun" ? ({ mode } as const) : null;
  const [resuming, setResuming] = useState(false);
  const clearCreateRequest = useCallback(() => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("new");
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);
  useEffect(() => {
    if (mode !== "resume") return;
    clearCreateRequest();
    setResuming(true);
  }, [mode, clearCreateRequest]);
  const create = (next: "initial" | "rerun") =>
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous);
      params.set("new", next);
      return params;
    });
  const startRun = () => create("initial");
  useContributionGeneration();
  usePluginPreferencesGeneration();
  const contributed = listRunViewContributions();

  const history = run?.executionHistory ?? [];
  const attempt = history.find((item) => item.executionId === selectedExecutionId) ?? null;
  const metrics = useAttemptMetrics(
    run ?? { projectId: "", experimentId: "", id: "" },
    run ? attempt : null,
  );
  const facts = useMemo(() => metricFacts(metrics.data?.records), [metrics.data]);
  // Where Files opens: the URL's attempt and log line, or an Open log / plugin action.
  const [focus, setFocus] = useState<FilesFocus | null>(null);
  const urlFocus = useMemo(
    (): FilesFocus | null =>
      logLine && selectedExecutionId ? { executionId: selectedExecutionId, line: logLine } : null,
    [logLine, selectedExecutionId],
  );

  if (!run) {
    return (
      <ErrorBar
        sentence="Run not found."
        explanation={`The workspace has no run with the identifier ${props.selection.objectId}.`}
      />
    );
  }

  const openView = (value: string, extra: { line?: number; attemptId?: string } = {}): void => {
    setActiveTab(value);
    const pinned = extra.attemptId ?? selectedExecutionId;
    // An attempt stays in the URL when it is not the latest, or when the URL already named it.
    const named = props.selection.objectType === "run" && props.selection.attemptId === pinned;
    setSelection({
      objectType: "run",
      objectId: run.id,
      objectView: value === "overview" ? undefined : (value as never),
      ...(pinned && (named || pinned !== history.at(-1)?.executionId) ? { attemptId: pinned } : {}),
      ...(extra.line ? { logLine: extra.line } : {}),
    });
  };
  const openLog = (executionId: string): void => {
    setFocus({ executionId, path: null });
    openView("files", { attemptId: executionId });
  };
  const openFile = (path: string): void => {
    if (selectedExecutionId) setFocus({ executionId: selectedExecutionId, path });
    openView("files");
  };
  const cancel = (execution: ExecutionRecordSummary): void =>
    void confirmAndStopExecution({ run, execution, confirm, onStopped: props.onRefresh });
  const openRun = (runId: string): void => setSelection({ objectType: "run", objectId: runId });
  const rerun = run.supersededBy
    ? (props.snapshot.runs.find((candidate) => candidate.id === run.supersededBy?.runId) ?? null)
    : null;
  const latest = history.at(-1) ?? null;
  const key = attemptStatus(latest);

  const picker = (
    <AttemptPicker
      history={history}
      selected={selectedExecutionId}
      onSelect={setSelectedExecutionId}
    />
  );
  const shownTab = runTabOf(activeTab, contributed);
  const status = latest?.status ?? "";
  const primary = !latest ? (
    <Button appearance="primary" disabled={!canWrite} onClick={startRun}>
      Start run
    </Button>
  ) : canCancel(status) ? (
    <Button icon={<StopFilled />} disabled={!canWrite} onClick={() => cancel(latest)}>
      Cancel
    </Button>
  ) : canResume(status) ? (
    <Button icon={<PlayRegular />} disabled={!canWrite} onClick={() => setResuming(true)}>
      Resume
    </Button>
  ) : (
    <Button icon={<ArrowClockwiseRegular />} disabled={!canWrite} onClick={() => create("rerun")}>
      Rerun
    </Button>
  );
  const tabs = [
    {
      value: "overview",
      label: "Overview",
      content: (
        <RunOverview
          run={run}
          attempt={attempt}
          runs={props.snapshot.runs}
          onOpenAttempt={setSelectedExecutionId}
          onOpenAttempts={() => openView("attempts")}
          onOpenLog={openLog}
          onOpenRun={openRun}
          onStart={startRun}
          onChanged={props.onRefresh}
        />
      ),
    },
    {
      value: "metrics",
      label: "Metrics",
      content: (
        <RunMetrics
          writeDeniedReason={writeDeniedReason}
          run={run}
          attempt={attempt}
          onAddReader={() => navigate(`${SETTINGS_ROOT}/ui-plugins`)}
          onOpenFiles={() => openView("files")}
        />
      ),
    },
    {
      value: "workflow",
      label: "Workflow",
      content: (
        <RunWorkflow
          run={run}
          attempt={attempt}
          snapshot={props.snapshot}
          onSelectAttempt={setSelectedExecutionId}
          onOpenTab={openView}
        />
      ),
    },
    {
      value: "parameters",
      label: "Parameters",
      content: (
        <RunParams
          run={run}
          experiment={experiment}
          assets={props.snapshot.assets}
          onOpenRun={openRun}
          onOpenAsset={(assetId) => setSelection({ objectType: "asset", objectId: assetId })}
          writeDeniedReason={writeDeniedReason}
          onChanged={props.onRefresh}
        />
      ),
    },
    {
      value: "files",
      label: "Files",
      content: (
        <RunFiles
          run={run}
          attempt={attempt}
          focus={focus ?? urlFocus}
          onOpenTab={openView}
          onReveal={(path) =>
            setSelection({
              objectType: "workspace-file",
              objectId: path,
              filePath: path,
              fileKind: "text",
            })
          }
        />
      ),
    },
    {
      value: "attempts",
      label: "Attempts",
      content: (
        <RunAttempts
          run={run}
          attempt={attempt}
          onStart={startRun}
          onOpenTab={openView}
          onOpenLog={openLog}
        />
      ),
    },
    ...contributed.map((contribution) => ({
      value: contribution.id,
      label: contribution.label,
      content: (
        <RunPluginView
          run={run}
          attempt={attempt}
          contribution={contribution}
          onOpenFile={openFile}
        />
      ),
    })),
  ];

  return (
    <AttemptControl.Provider value={compact ? null : picker}>
      <EntityPage
        header={
          compact ? (
            <CompactHeader
              run={run}
              attempt={attempt}
              experiment={experiment?.name}
              picker={picker}
            />
          ) : undefined
        }
        title={runLabel(run)}
        trail={buildTrail(props.selection, "projects", props.snapshot).slice(0, -1)}
        status={<StatusBadge status={key} />}
        primary={embedded ? undefined : primary}
        actions={
          !embedded && (
            <RunEditorActions
              run={run}
              pageExecutionId={selectedExecutionId}
              onCreated={() => {
                props.onRefresh();
                // The new attempt is the latest: the page follows it on Overview.
                setActiveTab("overview");
                setSelection({ objectType: "run", objectId: run.id });
              }}
              onOpenLogs={() => selectedExecutionId && openLog(selectedExecutionId)}
              onHarvested={(path) => {
                void queryClient.invalidateQueries({ queryKey: knowledgeKeys.lists() });
                if (path) setSelection({ objectType: "knowledge", objectId: path });
              }}
              request={createRequest}
              onRequestHandled={clearCreateRequest}
            />
          )
        }
        activeTab={shownTab}
        onActiveTabChange={(value) => {
          if (value === "files") setFocus(null);
          openView(value);
        }}
        tabs={tabs}
      />
      {attempt ? (
        <ResumeDialog
          open={resuming}
          onOpenChange={setResuming}
          run={run}
          base={attempt}
          facts={facts}
          continueTraining={key === "stopped"}
          rerunNote={run.supersededBy ? rerunNote(run.supersededBy, rerun, Date.now()) : null}
          onSubmitted={() => {
            props.onRefresh();
            setActiveTab("overview");
            setSelection({ objectType: "run", objectId: run.id });
          }}
        />
      ) : null}
      {confirmDialog}
    </AttemptControl.Provider>
  );
}
