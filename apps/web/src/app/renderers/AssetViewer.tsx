import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  SkeletonItem,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArchiveRegular,
  ArrowDownloadRegular,
  LinkRegular,
  MoreHorizontalRegular,
} from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useQuery } from "@tanstack/react-query";
import { type JSX, type ReactNode, useMemo, useState } from "react";
import { assetsApi } from "@/api";
import { apiErrorMessage } from "@/api/errors";
import { ApiError } from "@/api/generated/core/ApiError";
import { AssetContent } from "@/app/assets/AssetContent";
import { AssetLineage, type LineageNodeSpec } from "@/app/assets/AssetLineage";
import {
  AssetDetails,
  copyText,
  DetailsPanel,
  ImportDetails,
  InputDetails,
  latestExecution,
  RunDetails,
} from "@/app/assets/AssetSections";
import { AssetKindIcon, AssetTile } from "@/app/assets/AssetTile";
import { assetContext, contextSentence, importSource } from "@/app/assets/assetContext";
import { kindOfAsset } from "@/app/assets/assetKinds";
import { EntityPage } from "@/app/components/entity";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import { usePreview } from "@/app/preview/PreviewContext";
import { runLabel, withRunTitles } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { mapAssets } from "@/app/state/api";
import { assetDetailQueryOptions } from "@/app/state/entityQueries";
import { useNavigationState } from "@/app/state/useNavigationState";
import type { AssetSummary, ScopedRendererProps } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatRelative } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { assetCitationsQueryOptions } from "@/plugins/knowledge/queries";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  assetViewerIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    color: tokens.colorNeutralForeground2,
  },
  assetViewerIcon2: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  menuPopover: {
    width: ui.column.description,
  },
  row: {
    position: "relative",
    display: "flex",
    minHeight: "0",
    flex: "1",
  },
  column: {
    display: "flex",
    minHeight: "0",
    minWidth: "0",
    flex: "1",
    flexDirection: "column",
    [ui.media.narrow]: {
      overflow: "auto",
    },
  },
  header: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalM,
    [ui.media.narrow]: {
      paddingInline: tokens.spacingHorizontalL,
    },
  },
  caption: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    flex: "none",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBottom: tokens.spacingVerticalL,
    [ui.media.narrow]: {
      paddingInline: tokens.spacingHorizontalL,
    },
  },
  loadingLineage: {
    height: ui.row.large,
    width: "100%",
    borderRadius: tokens.borderRadiusMedium,
  },
  assetViewerColumn: {
    display: "flex",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    [ui.media.narrow]: {
      minHeight: ui.measure.form,
      paddingInline: tokens.spacingHorizontalL,
    },
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
});

/** Which lineage node's details are open. */
type Picked =
  | { kind: "self" }
  | { kind: "origin" }
  | { kind: "input"; assetId: string }
  | { kind: "user"; key: string };

const runKey = (run: WorkspaceRunRow): string => `${run.projectId}/${run.id}`;

const extraText = (extra: Record<string, unknown> | undefined, key: string): string | null => {
  const value = extra?.[key];
  return typeof value === "string" && value ? value : null;
};

const samePick = (left: Picked | null, right: Picked): boolean =>
  left !== null && JSON.stringify(left) === JSON.stringify(right);

export const AssetViewer = (
  props: ScopedRendererProps<"assets" | "runs" | "experiments" | "workflows">,
): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { selection, snapshot } = props;
  const preview = usePreview();
  const { setSelection } = useNavigationState(snapshot);
  const [picked, setPicked] = useState<Picked | null>(null);
  const detail = useQuery(assetDetailQueryOptions(selection.objectId));
  const summary = useMemo(() => (detail.data ? mapAssets([detail.data])[0] : null), [detail.data]);
  const inventory = useScopeRuns({}, Boolean(summary));
  const citations = useQuery({
    ...assetCitationsQueryOptions(selection.objectId),
    enabled: Boolean(summary),
  });
  const runs = useMemo(() => withRunTitles(inventory.rows), [inventory.rows]);
  const context = useMemo(
    () => (summary ? assetContext(summary, snapshot.assets, runs) : null),
    [summary, snapshot.assets, runs],
  );

  if (detail.error instanceof ApiError && detail.error.status === 404) {
    return (
      <ErrorBar
        sentence="Asset not found."
        detail={apiErrorMessage(detail.error, selection.objectId)}
      />
    );
  }
  if (detail.error) {
    return (
      <ErrorBar
        sentence="Cannot load asset."
        detail={detail.error instanceof Error ? detail.error.message : "Failed to load asset"}
      />
    );
  }

  if (!summary || !context) return <WorkbenchOperationState kind="loading" title="Loading asset" />;
  const asset = detail.data ?? null;
  const { producer, imported, kind } = context;
  const origin = summary.origin;
  const reference = asset?.ref ?? summary.ref ?? null;
  const file = asset?.path || null;

  const toggle = (pick: Picked): void =>
    setPicked((current) => (samePick(current, pick) ? null : pick));
  const openRun = (run: WorkspaceRunRow): void =>
    preview.open({
      kind: "run",
      runId: run.id,
      projectId: run.projectId,
      experimentId: run.experimentId,
      workspaceKey: run.workspaceKey,
    });
  const openAsset = (item: AssetSummary): void =>
    setSelection({ objectType: "asset", objectId: item.id });

  const runNode = (run: WorkspaceRunRow, pick: Picked, sub?: string): LineageNodeSpec => ({
    key: runKey(run),
    label: runLabel(run),
    sub,
    status: latestExecution(run)?.status ?? null,
    mono: true,
    selected: samePick(picked, pick),
    onClick: () => toggle(pick),
  });
  const producerSub = [origin?.executionId, origin?.task ? `task ${origin.task}` : null]
    .filter(Boolean)
    .join(" · ");
  const originNode: LineageNodeSpec | null = imported
    ? {
        key: "import",
        label: importSource(origin?.uri ?? null),
        sub: origin?.drift ?? `imported ${formatRelative(summary.updatedAt)}`,
        icon: <LinkRegular aria-hidden className={layoutStyles.icon} />,
        mono: true,
        selected: samePick(picked, { kind: "origin" }),
        onClick: () => toggle({ kind: "origin" }),
      }
    : producer
      ? runNode(producer, { kind: "origin" }, producerSub || undefined)
      : null;

  const panel = ((): ReactNode => {
    if (!picked) return null;
    const close = (): void => setPicked(null);
    if (picked.kind === "self")
      return (
        <DetailsPanel title={summary.name} icon={<AssetKindIcon kind={kind} />} onClose={close}>
          <AssetDetails
            asset={summary}
            reference={reference}
            digest={extraText(asset?.extra, "digest")}
            file={file}
            registered={asset?.createdAt ?? summary.updatedAt}
            citations={citations.data ?? []}
            citationsLoading={citations.isPending}
            onOpenCitation={(path) => setSelection({ objectType: "knowledge", objectId: path })}
          />
        </DetailsPanel>
      );
    if (picked.kind === "origin" && imported)
      return (
        <DetailsPanel
          title={importSource(origin?.uri ?? null)}
          icon={<LinkRegular aria-hidden className={layoutStyles.assetViewerIcon} />}
          onClose={close}
        >
          <ImportDetails asset={summary} />
        </DetailsPanel>
      );
    const run =
      picked.kind === "origin"
        ? producer
        : picked.kind === "user"
          ? (context.usedBy.find((item) => runKey(item) === picked.key) ?? null)
          : null;
    if (run)
      return (
        <DetailsPanel
          title={runLabel(run)}
          icon={<StatusIcon of={latestExecution(run) ?? null} />}
          openLabel="Open run"
          onOpen={() => openRun(run)}
          onClose={close}
        >
          <RunDetails
            run={run}
            executionId={picked.kind === "origin" ? (origin?.executionId ?? null) : null}
            task={picked.kind === "origin" ? (origin?.task ?? null) : null}
            inputs={picked.kind === "origin" ? context.inputs : undefined}
            onPickInput={(input) => setPicked({ kind: "input", assetId: input.id })}
          />
        </DetailsPanel>
      );
    const input =
      picked.kind === "input"
        ? (context.inputs.find((item) => item.id === picked.assetId) ?? null)
        : null;
    if (input)
      return (
        <DetailsPanel
          title={input.name}
          icon={<AssetKindIcon kind={kindOfAsset(input)} />}
          openLabel="Open asset"
          onOpen={() => openAsset(input)}
          onClose={close}
        >
          <InputDetails asset={input} />
        </DetailsPanel>
      );
    return null;
  })();

  const actions = (
    <>
      <Tooltip content="Download asset" relationship="label">
        <Button
          appearance="subtle"
          size="small"
          as="a"
          href={assetsApi.downloadUrl(summary.id)}
          download
          aria-label="Download asset"
          icon={<ArrowDownloadRegular className={layoutStyles.assetViewerIcon2} />}
        />
      </Tooltip>
      <Menu>
        <Tooltip content="More actions" relationship="label">
          <MenuTrigger disableButtonEnhancement>
            <Button
              appearance="subtle"
              size="small"
              aria-label="More actions"
              icon={<MoreHorizontalRegular className={layoutStyles.assetViewerIcon2} />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover className={layoutStyles.menuPopover}>
          <MenuList>
            {reference ? (
              <MenuItem onClick={() => copyText(reference, "ref")}>Copy ref</MenuItem>
            ) : null}
            <MenuItem onClick={() => copyText(summary.id, "asset id")}>Copy asset id</MenuItem>
            {file ? (
              <MenuItem onClick={() => copyText(file, "file name")}>Copy file name</MenuItem>
            ) : null}
          </MenuList>
        </MenuPopover>
      </Menu>
    </>
  );

  return (
    <EntityPage icon={ArchiveRegular} title={summary.name} actions={actions}>
      <div className={layoutStyles.row}>
        <div className={layoutStyles.column}>
          <header className={layoutStyles.header}>
            <AssetTile kind={kind} />
            <p className={layoutStyles.caption}>
              {contextSentence(context, runLabel, citations.data?.length ?? null)}
            </p>
          </header>
          <div className={layoutStyles.content}>
            {inventory.query.isPending ? (
              <SkeletonItem
                role="status"
                aria-label="Loading lineage"
                className={layoutStyles.loadingLineage}
              />
            ) : (
              <AssetLineage
                inputs={context.inputs.map((input) => ({
                  key: input.id,
                  label: input.name,
                  icon: <AssetKindIcon kind={kindOfAsset(input)} />,
                  selected: samePick(picked, { kind: "input", assetId: input.id }),
                  onClick: () => toggle({ kind: "input", assetId: input.id }),
                }))}
                origin={originNode}
                originTitle={
                  origin?.kind === "external"
                    ? "Linked at"
                    : imported
                      ? "Imported from"
                      : "Produced by"
                }
                self={{
                  key: summary.id,
                  label: summary.name,
                  icon: <AssetKindIcon kind={kind} />,
                  selected: samePick(picked, { kind: "self" }),
                  onClick: () => toggle({ kind: "self" }),
                }}
                usedBy={context.usedBy.map((run) =>
                  runNode(run, { kind: "user", key: runKey(run) }),
                )}
              />
            )}
          </div>
          <div className={layoutStyles.assetViewerColumn}>
            <div className={layoutStyles.scrollArea}>
              <AssetContent asset={summary} kind={kind} mode="full" />
            </div>
          </div>
        </div>
        {panel}
      </div>
    </EntityPage>
  );
};
