/**
 * Run · Parameters: what this run set, beside how many runs of the experiment
 * share each value and which others were tried; what it left unset; and, in
 * the pane, the runs nearest to it and the run's own identity.
 */

import { Button, Link, SearchBox, ToggleButton } from "@fluentui/react-components";
import {
  BranchRegular,
  CalendarRegular,
  CopyRegular,
  DocumentTextRegular,
  FingerprintRegular,
  HistoryRegular,
  NumberSymbolRegular,
  PanelBottomExpandRegular,
} from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import { CreateRunDialog } from "@/app/components/CreateRunDialog";
import { CopyButton, EmptyState } from "@/app/components/entity";
import {
  BarGroup,
  DetailPane,
  Fact,
  FactList,
  IconAction,
  PaneSection,
  View,
  ViewBar,
} from "@/app/components/entity/view";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import {
  closestRuns,
  isSet,
  type ParameterKey,
  parameterGroups,
  parameterKeys,
  parameterMeaning,
} from "@/app/renderers/experiment/experimentParamsModel";
import {
  FailedValue,
  ParameterTable,
  ParameterValues,
} from "@/app/renderers/experiment/ParameterTable";
import { useTableParts } from "@/app/renderers/experiment/TableParts";
import { ClosestRuns, type SiblingRun } from "@/app/renderers/run/ClosestRuns";
import { runPresentationStatus, runSummaryFromRow } from "@/app/runs/projections";
import { experimentWorkflowLabel } from "@/app/state/api";
import { latestStatus } from "@/app/status/vocabulary";
import type { AssetSummary, ExperimentSummary, RunSummary } from "@/app/types";
import { copyText } from "@/lib/copyText";
import { formatDateTime, shortHash } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";

const MAX_CLOSEST = 5;

export interface RunParamsProps {
  run: RunSummary;
  experiment: ExperimentSummary | undefined;
  assets: readonly AssetSummary[];
  writeDeniedReason?: string | null;
  onOpenRun: (runId: string) => void;
  onOpenAsset: (assetId: string) => void;
  onChanged: () => void;
}

/** The experiment's runs with their parameters, this one as its page shows it. */
const useSiblings = (run: RunSummary): SiblingRun[] => {
  const { rows } = useScopeRuns({ experimentId: run.experimentId }, true);
  return useMemo(
    () => [
      {
        id: run.id,
        parameters: run.parameters ?? {},
        status: latestStatus(run.executionHistory),
        summary: run,
      },
      ...rows
        .filter((row) => row.id !== run.id)
        .map((row) => ({
          id: row.id,
          parameters: row.parameters ?? {},
          status: runPresentationStatus(row),
          summary: runSummaryFromRow(row),
        })),
    ],
    [run, rows],
  );
};

const Identity = ({
  run,
  assets,
  onOpenAsset,
}: Pick<RunParamsProps, "run" | "assets" | "onOpenAsset">): JSX.Element => {
  const parts = useTableParts();
  const copied = (value: string, label: string): JSX.Element => (
    <span className={parts.inline}>
      {shortHash(value)}
      <CopyButton value={value} label={label} />
    </span>
  );
  return (
    <PaneSection title="This run">
      <FactList>
        <Fact icon={NumberSymbolRegular} label="Run id">
          {copied(run.id, "run id")}
        </Fact>
        <Fact icon={FingerprintRegular} label="Definition">
          {run.definitionHash && copied(run.definitionHash, "definition hash")}
        </Fact>
        <Fact icon={HistoryRegular} label="Experiment revision">
          {run.experimentRevisionId && copied(run.experimentRevisionId, "experiment revision")}
        </Fact>
        <Fact icon={CalendarRegular} label="Created">
          {formatDateTime(run.createdAt)}
        </Fact>
        {(run.inputs ?? []).map((assetId) => (
          <Fact key={assetId} icon={DocumentTextRegular} label="Input">
            <Link as="button" onClick={() => onOpenAsset(assetId)}>
              {assets.find((asset) => asset.id === assetId)?.name ?? assetId}
            </Link>
          </Fact>
        ))}
      </FactList>
    </PaneSection>
  );
};

export const RunParams = ({
  run,
  experiment,
  assets,
  writeDeniedReason,
  onOpenRun,
  onOpenAsset,
  onChanged,
}: RunParamsProps): JSX.Element => {
  const parts = useTableParts();
  const [query, setQuery] = useState("");
  const [unset, setUnset] = useState(false);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [paneOpen, setPaneOpen] = useState(true);
  const [creating, setCreating] = useState(false);
  const siblings = useSiblings(run);
  const keys = useMemo(() => parameterKeys(siblings), [siblings]);
  const own = run.parameters ?? {};
  const mine = keys.filter((entry) => isSet(own[entry.key]));
  const missing = keys.filter((entry) => !isSet(own[entry.key]));
  const listed = unset ? missing : mine;
  const needle = query.trim().toLowerCase();
  const groups = parameterGroups(
    listed.filter((entry) => !needle || entry.key.toLowerCase().includes(needle)),
    "name",
  );
  const closest = useMemo(() => {
    const [self, ...others] = siblings;
    return self ? closestRuns(self, others, MAX_CLOSEST) : [];
  }, [siblings]);

  const ownValue = (entry: ParameterKey) =>
    entry.values.find((value) => value.runs.some((member) => member.id === run.id));
  const others = (entry: ParameterKey): JSX.Element => {
    const current = ownValue(entry);
    return <ParameterValues values={entry.values.filter((value) => value !== current)} />;
  };
  const columns = unset
    ? [
        { id: "values", label: "Values in other runs", cell: others },
        {
          id: "runs",
          label: "Runs that set it",
          numeric: true,
          cell: (entry: ParameterKey) => entry.runs.length,
        },
      ]
    : [
        {
          id: "value",
          label: "Value",
          cell: (entry: ParameterKey) => {
            const value = ownValue(entry);
            return (
              <span className={parts.inline}>
                {value?.text}
                {value?.failed && siblings.length > 1 && <FailedValue />}
              </span>
            );
          },
        },
        {
          id: "runs",
          label: "Runs with this value",
          numeric: true,
          cell: (entry: ParameterKey) => ownValue(entry)?.runs.length,
        },
        { id: "others", label: "Other values", cell: others },
      ];

  return (
    <View>
      <ViewBar
        label="Parameters"
        end={
          <BarGroup>
            <Button
              size="small"
              appearance="subtle"
              icon={<CopyRegular />}
              onClick={() => void copyText(JSON.stringify(own, null, 2), "parameters")}
            >
              Copy
            </Button>
            <Button
              size="small"
              appearance="subtle"
              icon={<BranchRegular />}
              disabled={!experiment || Boolean(writeDeniedReason)}
              title={writeDeniedReason ?? undefined}
              onClick={() => setCreating(true)}
            >
              New run from these
            </Button>
            {!paneOpen && (
              <IconAction
                label="Show closest runs"
                icon={PanelBottomExpandRegular}
                onClick={() => setPaneOpen(true)}
              />
            )}
          </BarGroup>
        }
      >
        <SearchBox
          size="small"
          appearance="underline"
          placeholder="Filter parameters"
          aria-label="Filter parameters"
          value={query}
          onChange={(_, data) => setQuery(data.value)}
        />
        <BarGroup>
          <ToggleButton
            size="small"
            appearance="subtle"
            checked={!unset}
            onClick={() => setUnset(false)}
          >
            {`Set ${mine.length}`}
          </ToggleButton>
          <ToggleButton
            size="small"
            appearance="subtle"
            checked={unset}
            onClick={() => setUnset(true)}
          >
            {`Not set ${missing.length}`}
          </ToggleButton>
        </BarGroup>
      </ViewBar>
      {groups.length === 0 ? (
        <EmptyState
          title={
            needle
              ? "No parameter matches this filter"
              : unset
                ? "This run sets every parameter its experiment uses"
                : "This run sets no parameter"
          }
          density="compact"
        />
      ) : (
        <ParameterTable
          groups={groups}
          columns={columns}
          isOpen={(head) => !closed.has(head)}
          onToggleGroup={(head) =>
            setClosed(
              new Set(
                closed.has(head) ? [...closed].filter((item) => item !== head) : [...closed, head],
              ),
            )
          }
          meaningOf={(key) => parameterMeaning(experiment?.parameterSpace, key)}
        />
      )}
      {paneOpen && (
        <DetailPane
          title={closest.length > 0 ? "Closest runs" : "No other runs to compare with"}
          height={ui.bottomPane.short}
          columns={`minmax(0, 1fr) ${ui.pane.initial}`}
          onClose={() => setPaneOpen(false)}
        >
          {closest.length > 0 ? <ClosestRuns closest={closest} onOpenRun={onOpenRun} /> : <span />}
          <Identity run={run} assets={assets} onOpenAsset={onOpenAsset} />
        </DetailPane>
      )}
      {creating && experiment && (
        <CreateRunDialog
          projectId={run.projectId}
          experimentId={run.experimentId}
          workflowFile={experimentWorkflowLabel(experiment)}
          initialParameters={own}
          open
          onOpenChange={setCreating}
          trigger={null}
          onRunCreated={(runId) => {
            setCreating(false);
            onChanged();
            onOpenRun(runId);
          }}
        />
      )}
    </View>
  );
};
