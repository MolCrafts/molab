/**
 * One asset: what it holds and what it was made from, with who uses it and
 * where it came from at the side.
 */

import {
  Badge,
  Button,
  Link,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  ToggleButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ArrowDownloadRegular, LinkRegular, MoreHorizontalRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQueries, useQuery } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { assetsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import { ApiError } from "@/api/generated/core/ApiError";
import { AssetContent } from "@/app/assets/AssetContent";
import { AssetFacts, FieldList, UsedBy } from "@/app/assets/AssetFacts";
import { AssetKindIcon } from "@/app/assets/AssetKindIcon";
import { useAssetTables } from "@/app/assets/AssetTables";
import { assetContext, producerOf } from "@/app/assets/assetContext";
import { ASSET_KIND_META, kindOfAsset } from "@/app/assets/assetKinds";
import {
  type AssetRow,
  assetRows,
  citedAssets,
  jsonFields,
  varyingNumbers,
} from "@/app/assets/assetsModel";
import { EntityPage } from "@/app/components/entity";
import {
  BarGroup,
  IconAction,
  Muted,
  PaneSection,
  ViewScroll,
  ViewSection,
  WorkFrame,
} from "@/app/components/entity/view";
import {
  canChart,
  type TableMode,
  TableModeToggle,
  TableSection,
} from "@/app/components/file/TableSection";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { experimentPath, projectPath, runPath } from "@/app/entities/paths";
import { runLabel, withRunTitles } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { mapAssets } from "@/app/state/api";
import {
  assetDetailQueryOptions,
  assetTextQueryOptions,
  projectAssetsQueryOptions,
} from "@/app/state/entityQueries";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { AssetSummary, BreadcrumbItem, ScopedRendererProps } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { copyText } from "@/lib/copyText";
import { formatBytes } from "@/lib/format-bytes";
import { ui } from "@/lib/ui-tokens";
import { knowledgeGraphQueryOptions } from "@/plugins/knowledge/queries";

const useStyles = makeStyles({
  fields: { maxWidth: ui.measure.panel },
  content: { display: "flex", flexDirection: "column", minHeight: 0, height: ui.measure.form },
  file: { display: "flex", alignItems: "center", columnGap: tokens.spacingHorizontalSNudge },
  right: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  rightHead: { "& > *": { justifyContent: "flex-end" } },
});

/** Columns of numbers shown for the files an asset was made from. */
const NUMBER_COLUMNS = 3;

const Contents = ({ row }: { row: AssetRow }): JSX.Element => {
  const styles = useStyles();
  const { asset, kind } = row;
  const [asText, setAsText] = useState(false);
  const [mode, setMode] = useState<TableMode>("chart");
  const tables = useMemo(() => (kind === "table" ? [row] : []), [kind, row]);
  const { sources } = useAssetTables(tables);
  const json = useQuery({
    ...assetTextQueryOptions(asset.id, ui.preview.textBytes),
    enabled: kind === "json",
  });
  const fields = json.data ? jsonFields(json.data.text) : null;
  const charts = canChart(sources);
  const controls = charts ? (
    <TableModeToggle mode={mode} onChange={setMode} />
  ) : (
    fields && (
      <BarGroup>
        <ToggleButton
          size="small"
          appearance="subtle"
          checked={!asText}
          onClick={() => setAsText(false)}
        >
          Fields
        </ToggleButton>
        <ToggleButton
          size="small"
          appearance="subtle"
          checked={asText}
          onClick={() => setAsText(true)}
        >
          Text
        </ToggleButton>
      </BarGroup>
    )
  );
  return (
    <ViewSection title="Contents" controls={controls}>
      {fields && !asText ? (
        <div className={styles.fields}>
          <FieldList fields={fields} />
        </div>
      ) : (
        <div className={styles.content}>
          {charts ? (
            <TableSection label={asset.name} sources={sources} mode={mode} />
          ) : (
            <AssetContent asset={asset} kind={kind} />
          )}
        </div>
      )}
    </ViewSection>
  );
};

const readTexts = (reads: readonly { data?: { text: string } }[]): (string | null)[] =>
  reads.map((read) => read.data?.text ?? null);

const MadeFromTable = ({
  inputs,
  runs,
  onOpenAsset,
}: {
  inputs: readonly AssetSummary[];
  runs: readonly WorkspaceRunRow[];
  onOpenAsset: (assetId: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const allJson = inputs.every((input) => kindOfAsset(input) === "json");
  const texts = useQueries({
    queries: inputs.map((input) => ({
      ...assetTextQueryOptions(input.id, ui.preview.textBytes),
      enabled: allJson,
    })),
    combine: readTexts,
  });
  const read = texts.flatMap((text) => text ?? []);
  const numbers = read.length === inputs.length ? varyingNumbers(read, NUMBER_COLUMNS) : [];
  return (
    <ViewSection title="Made from" controls={<Muted>{inputs.length} files</Muted>}>
      <Table size="small" aria-label="Made from">
        <TableHeader>
          <TableRow>
            <TableHeaderCell>
              <Muted>File</Muted>
            </TableHeaderCell>
            <TableHeaderCell>
              <Muted>Run</Muted>
            </TableHeaderCell>
            {[...numbers, "Size"].map((name) => (
              <TableHeaderCell key={name} className={styles.rightHead}>
                <Muted>{name}</Muted>
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {inputs.map((input, index) => {
            const run = producerOf(input, runs);
            const fields = new Map(jsonFields(texts[index] ?? "") ?? []);
            return (
              <TableRow key={input.id}>
                <TableCell>
                  <span className={styles.file}>
                    <AssetKindIcon kind={kindOfAsset(input)} />
                    <Link as="button" appearance="subtle" onClick={() => onOpenAsset(input.id)}>
                      {input.name}
                    </Link>
                  </span>
                </TableCell>
                <TableCell>{run ? runLabel(run) : ""}</TableCell>
                {numbers.map((name) => (
                  <TableCell key={name} className={styles.right}>
                    {fields.get(name)}
                  </TableCell>
                ))}
                <TableCell className={styles.right}>{formatBytes(input.sizeBytes)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </ViewSection>
  );
};

const trailOf = (run: WorkspaceRunRow | null): BreadcrumbItem[] =>
  run
    ? [
        {
          kind: "project",
          label: run.projectName || run.projectId,
          to: projectPath(run.projectId),
        },
        {
          kind: "experiment",
          label: run.experimentName || run.experimentId,
          to: experimentPath(run.projectId, run.experimentId),
        },
        {
          kind: "run",
          label: runLabel(run),
          to: runPath(run.projectId, run.experimentId, run.id),
        },
      ]
    : [];

export const AssetViewer = ({
  selection,
  snapshot,
}: ScopedRendererProps<"assets" | "runs" | "experiments" | "workflows">): JSX.Element => {
  const navigate = useNavigate();
  const { setSelection } = useNavigationState(snapshot);
  const detail = useQuery(assetDetailQueryOptions(selection.objectId));
  const summary = useMemo(() => (detail.data ? mapAssets([detail.data])[0] : null), [detail.data]);
  const projectId = summary?.origin?.projectId ?? summary?.projectId ?? "";
  const siblings = useQuery({
    ...projectAssetsQueryOptions(projectId),
    enabled: Boolean(projectId),
  });
  const inventory = useScopeRuns({}, Boolean(summary));
  const graph = useQuery(knowledgeGraphQueryOptions());
  const runs = useMemo(() => withRunTitles(inventory.rows), [inventory.rows]);
  const row = useMemo(
    () => (summary ? assetRows([summary], runs, citedAssets(graph.data), [])[0] : undefined),
    [summary, runs, graph.data],
  );

  if (detail.error)
    return detail.error instanceof ApiError && detail.error.status === 404 ? (
      <ErrorBar
        sentence="Asset not found."
        detail={apiErrorMessage(detail.error, selection.objectId)}
      />
    ) : (
      <ErrorBar sentence="Cannot load asset." detail={detail.error.message} />
    );
  if (!summary || !row) return <WorkbenchOperationState kind="loading" title="Loading asset" />;

  const { inputs } = assetContext(summary, mapAssets(siblings.data ?? [], projectId), runs);
  const { label, icon: KindIcon } = ASSET_KIND_META[row.kind];
  const reference = detail.data?.ref ?? summary.ref ?? null;
  const digest = detail.data?.extra?.digest;
  const file = detail.data?.path;
  const openAsset = (objectId: string): void => setSelection({ objectType: "asset", objectId });
  const openRun = (run: WorkspaceRunRow): void =>
    void navigate(runPath(run.projectId, run.experimentId, run.id));

  return (
    <EntityPage
      title={summary.name}
      trail={trailOf(row.run)}
      status={
        <Badge appearance="outline" icon={<KindIcon />}>
          {label}
        </Badge>
      }
      primary={
        <Button
          icon={<ArrowDownloadRegular />}
          as="a"
          href={assetsApi.downloadUrl(summary.id)}
          download
        >
          Download
        </Button>
      }
      actions={
        <>
          <IconAction
            label="Copy reference"
            icon={LinkRegular}
            disabled={!reference}
            onClick={() => copyText(reference ?? "", "reference")}
          />
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Tooltip content="More actions" relationship="label">
                <Button appearance="subtle" size="small" icon={<MoreHorizontalRegular />} />
              </Tooltip>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem onClick={() => copyText(summary.id, "asset id")}>Copy asset id</MenuItem>
                {file && (
                  <MenuItem onClick={() => copyText(file, "file name")}>Copy file name</MenuItem>
                )}
              </MenuList>
            </MenuPopover>
          </Menu>
        </>
      }
    >
      <WorkFrame
        bar={null}
        right={
          <>
            <PaneSection title="Used by">
              <UsedBy
                docs={row.docs}
                runs={row.runs}
                onOpenDoc={(objectId) => setSelection({ objectType: "knowledge", objectId })}
                onOpenRun={openRun}
              />
            </PaneSection>
            <PaneSection title="Details">
              <AssetFacts
                asset={summary}
                run={row.run}
                digest={typeof digest === "string" ? digest : null}
                onOpenRun={openRun}
              />
            </PaneSection>
          </>
        }
      >
        <ViewScroll>
          <Contents key={summary.id} row={row} />
          {inputs.length > 0 && (
            <MadeFromTable inputs={inputs} runs={runs} onOpenAsset={openAsset} />
          )}
        </ViewScroll>
      </WorkFrame>
    </EntityPage>
  );
};
