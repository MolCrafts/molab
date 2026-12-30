/**
 * The assets of a workspace, a project or an experiment: every file its runs
 * registered and every import, grouped, with the picked one under the table.
 * Ticked files are downloaded, cited or given to a new run together; delimited
 * files of one name are drawn on one plot.
 */

import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  SearchBox,
  ToggleButton,
  Tooltip,
} from "@fluentui/react-components";
import {
  ArrowDownloadRegular,
  DismissRegular,
  LinkRegular,
  PlayRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { type UseQueryResult, useQueries, useQuery } from "@tanstack/react-query";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { assetsApi, type projectsApi } from "@/api";
import { BarDivider, BarGroup, BarPick, Muted, View, ViewBar } from "@/app/components/entity/view";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { experimentPath, runPath } from "@/app/entities/paths";
import { naturalCompare } from "@/app/renderers/experiment/runFacts";
import { withRunTitles } from "@/app/runs/runTitle";
import { mapAssets } from "@/app/state/api";
import { projectAssetsQueryOptions } from "@/app/state/entityQueries";
import { WorkbenchOperationState } from "@/components/workbench";
import { copyText } from "@/lib/copyText";
import { formatBytes } from "@/lib/format-bytes";
import { ui } from "@/lib/ui-tokens";
import { knowledgeGraphQueryOptions } from "@/plugins/knowledge/queries";
import { AssetPane } from "./AssetPane";
import { AssetsTable } from "./AssetsTable";
import { ComparePane } from "./AssetTables";
import { ASSET_KIND_META, type AssetKind } from "./assetKinds";
import { type AssetGroupBy, assetRows, citedAssets, filterRows, groupRows } from "./assetsModel";

const useStyles = makeStyles({ search: { width: ui.pane.rail } });

const ALL = "";
const distinct = (names: readonly string[]): string[] =>
  [...new Set(names.filter(Boolean))].sort(naturalCompare);
const withAll = (names: readonly string[]): { value: string; label: string }[] => [
  { value: ALL, label: "All" },
  ...names.map((name) => ({ value: name, label: name })),
];
const NONE: ReadonlySet<never> = new Set();

const GROUPS: readonly { value: AssetGroupBy; label: string }[] = [
  { value: "name", label: "Name" },
  { value: "project", label: "Project" },
  { value: "experiment", label: "Experiment" },
  { value: "run", label: "Run" },
  { value: "task", label: "Task" },
];

/** Start each file's download; the browser saves them one by one. */
const downloadAll = (assetIds: readonly string[]): void => {
  for (const id of assetIds) {
    const link = document.createElement("a");
    link.href = assetsApi.downloadUrl(id);
    link.download = "";
    link.click();
  }
};

interface StartIn {
  id: string;
  name: string;
  projectId: string;
}

type StoredAssets = Awaited<ReturnType<typeof projectsApi.listProjectAssets>>;

const combineStored = (results: readonly UseQueryResult<StoredAssets>[]) => ({
  lists: results.map((result) => result.data),
  pending: results.some((result) => result.isPending),
  error: results.find((result) => result.error)?.error ?? null,
});

/** Start a run given the ticked files: in this experiment, or in one picked from a menu. */
const UseAsInputs = ({
  experiments,
  only,
  deniedReason,
  onStart,
}: {
  experiments: readonly StartIn[];
  only: StartIn | undefined;
  deniedReason: string | null;
  onStart: (experiment: StartIn) => void;
}): JSX.Element => {
  const button = (
    <Button
      size="small"
      appearance="subtle"
      icon={<PlayRegular />}
      disabled={Boolean(deniedReason)}
      title={deniedReason ?? undefined}
      onClick={only ? () => onStart(only) : undefined}
    >
      Use as inputs
    </Button>
  );
  if (only) return button;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>{button}</MenuTrigger>
      <MenuPopover>
        <MenuList>
          {experiments.map((experiment) => (
            <MenuItem
              key={`${experiment.projectId}/${experiment.id}`}
              onClick={() => onStart(experiment)}
            >
              New run in {experiment.name}
            </MenuItem>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
};

export interface AssetsTabProps {
  /** Where the files are: one project, or all of a workspace. */
  projects: readonly { id: string; name: string }[];
  /** Only what this experiment's runs registered; everything without it. */
  experimentId?: string;
  /** The experiments a run can be started in. */
  experiments: readonly StartIn[];
  writeDeniedReason: string | null;
  /** What to show when there is nothing at all. */
  empty: ReactNode;
  onSelect: (selection: { objectType: "asset" | "knowledge"; objectId: string }) => void;
}

export const AssetsTab = ({
  projects,
  experimentId,
  experiments,
  writeDeniedReason,
  empty,
  onSelect,
}: AssetsTabProps): JSX.Element => {
  const styles = useStyles();
  const navigate = useNavigate();
  const stored = useQueries({
    queries: projects.map(({ id }) => projectAssetsQueryOptions(id)),
    combine: combineStored,
  });
  const [only] = projects;
  const inventory = useScopeRuns({ projectId: projects.length === 1 ? only?.id : undefined }, true);
  const graph = useQuery(knowledgeGraphQueryOptions());
  const titled = useMemo(() => withRunTitles(inventory.rows), [inventory.rows]);
  const assets = useMemo(
    () => stored.lists.flatMap((list, index) => mapAssets(list ?? [], projects[index]?.id)),
    [stored.lists, projects],
  );
  const rows = useMemo(
    () =>
      assetRows(
        assets.filter((asset) => !experimentId || asset.origin?.experimentId === experimentId),
        titled,
        citedAssets(graph.data),
        projects,
      ),
    [assets, experimentId, titled, graph.data, projects],
  );
  const [query, setQuery] = useState("");
  const [kinds, setKinds] = useState<ReadonlySet<AssetKind>>(NONE);
  const [project, setProject] = useState(ALL);
  const [experiment, setExperiment] = useState(ALL);
  const [groupBy, setGroupBy] = useState<AssetGroupBy>("name");
  const [picked, setPicked] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(NONE);
  const [compareClosed, setCompareClosed] = useState(false);

  const shown = useMemo(
    () =>
      filterRows(rows, query, kinds).filter(
        (row) =>
          (project === ALL || row.project === project) &&
          (experiment === ALL || row.experiment === experiment),
      ),
    [rows, query, kinds, project, experiment],
  );
  const groups = useMemo(() => groupRows(shown, groupBy), [shown, groupBy]);
  const ticked = useMemo(
    () =>
      rows
        .filter((row) => selected.has(row.asset.id))
        .sort((left, right) => naturalCompare(left.label, right.label)),
    [rows, selected],
  );
  const pickedRow = rows.find((row) => row.asset.id === picked);

  if (stored.error)
    return <ErrorBar sentence="Could not load the assets." detail={stored.error.message} />;
  if (stored.pending || inventory.query.isPending)
    return <WorkbenchOperationState kind="loading" title="Loading assets" />;
  if (rows.length === 0) return <View>{empty}</View>;

  const present = (Object.keys(ASSET_KIND_META) as AssetKind[]).filter((kind) =>
    rows.some((row) => row.kind === kind),
  );
  const many = projects.length > 1;
  const makers = distinct(
    rows.filter((row) => project === ALL || row.project === project).map((row) => row.experiment),
  );
  const size = shown.reduce((sum, row) => sum + (row.asset.sizeBytes ?? 0), 0);
  const tickedIds = ticked.map((row) => row.asset.id);
  const tickedName = ticked[0]?.asset.name ?? "";
  const comparable =
    ticked.length > 1 &&
    ticked.every((row) => row.kind === "table" && row.asset.name === tickedName);
  const select = (ids: readonly string[], on: boolean): void => {
    setCompareClosed(false);
    setSelected((current) => {
      const rest = [...current].filter((id) => !ids.includes(id));
      return new Set(on ? [...rest, ...ids] : rest);
    });
  };
  const toggleKind = (kind: AssetKind): void =>
    setKinds(
      (current) =>
        new Set(current.has(kind) ? [...current].filter((k) => k !== kind) : [...current, kind]),
    );

  const startRun = (target: StartIn): void => {
    const search = new URLSearchParams({ run: "new", inputs: tickedIds.join(" ") });
    const view = experimentId ? "assets" : "overview";
    void navigate(`${experimentPath(target.projectId, target.id, view)}?${search}`);
  };
  const groupPick = (
    <BarPick
      label="Group by"
      value={groupBy}
      options={GROUPS.filter(
        ({ value }) => (value !== "project" || many) && (value !== "experiment" || !experimentId),
      )}
      onChange={setGroupBy}
    />
  );
  return (
    <View>
      {ticked.length > 0 ? (
        <ViewBar label="Selected assets" end={groupPick}>
          <Button
            size="small"
            appearance="subtle"
            icon={<DismissRegular />}
            aria-label={`Clear the selection of ${ticked.length}`}
            onClick={() => setSelected(NONE)}
          >
            {ticked.length} selected
          </Button>
          <BarDivider />
          <BarGroup>
            <Button
              size="small"
              appearance="subtle"
              icon={<ArrowDownloadRegular />}
              onClick={() => downloadAll(tickedIds)}
            >
              Download
            </Button>
            <Button
              size="small"
              appearance="subtle"
              icon={<LinkRegular />}
              onClick={() =>
                copyText(
                  ticked.flatMap((row) => row.asset.ref ?? []).join("\n"),
                  `${ticked.length} references`,
                )
              }
            >
              Copy references
            </Button>
            <UseAsInputs
              experiments={experiments}
              only={experimentId ? experiments[0] : undefined}
              deniedReason={writeDeniedReason}
              onStart={startRun}
            />
          </BarGroup>
        </ViewBar>
      ) : (
        <ViewBar
          end={
            <>
              <Muted>
                {shown.length} {shown.length === 1 ? "file" : "files"}, {formatBytes(size)}
              </Muted>
              {many && (
                <BarPick
                  label="Project"
                  value={project}
                  options={withAll(distinct(rows.map((row) => row.project)))}
                  onChange={(next) => {
                    setProject(next);
                    setExperiment(ALL);
                  }}
                />
              )}
              {!experimentId && (
                <BarPick
                  label="Experiment"
                  value={experiment}
                  options={withAll(makers)}
                  onChange={setExperiment}
                />
              )}
              {groupPick}
            </>
          }
        >
          <SearchBox
            appearance="underline"
            size="small"
            className={styles.search}
            placeholder="Filter assets"
            value={query}
            onChange={(_, { value }) => setQuery(value)}
          />
          <BarGroup>
            {present.map((kind) => {
              const { icon: Icon, label } = ASSET_KIND_META[kind];
              const count = rows.filter((row) => row.kind === kind).length;
              return (
                <Tooltip key={kind} content={label} relationship="description">
                  <ToggleButton
                    size="small"
                    appearance="subtle"
                    icon={<Icon />}
                    aria-label={`${label}, ${count}`}
                    checked={kinds.has(kind)}
                    onClick={() => toggleKind(kind)}
                  >
                    {String(count)}
                  </ToggleButton>
                </Tooltip>
              );
            })}
          </BarGroup>
        </ViewBar>
      )}
      <AssetsTable
        key={groupBy}
        groups={groups}
        groupBy={groupBy}
        showExperiment={!experimentId && groupBy !== "experiment"}
        picked={picked}
        onPick={setPicked}
        selected={selected}
        onSelect={select}
      />
      {comparable && !compareClosed ? (
        <ComparePane name={tickedName} rows={ticked} onClose={() => setCompareClosed(true)} />
      ) : (
        pickedRow && (
          <AssetPane
            key={pickedRow.asset.id}
            row={pickedRow}
            assets={assets}
            runs={titled}
            onOpenAsset={(objectId) => onSelect({ objectType: "asset", objectId })}
            onOpenRun={(run) => void navigate(runPath(run.projectId, run.experimentId, run.id))}
            onOpenDoc={(objectId) => onSelect({ objectType: "knowledge", objectId })}
            onClose={() => setPicked(null)}
          />
        )
      )}
    </View>
  );
};
