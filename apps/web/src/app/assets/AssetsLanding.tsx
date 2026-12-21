/**
 * `/assets` (L08 v3): every asset in its context — under the experiment and
 * the run that produced it, imports under Imported with where they came
 * from. A row previews on click and opens on double-click or Enter. Group by
 * is an icon menu; Import asset is the one button.
 */
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  BeakerRegular,
  BookOpenRegular,
  CheckmarkRegular,
  GroupRegular,
  LinkRegular,
} from "@fluentui/react-icons";
import { WorkspaceDocumentActions } from "@molcrafts/ui/workspace";
import { useQueries } from "@tanstack/react-query";
import { type JSX, useMemo, useState } from "react";
import { usePermissions } from "@/app/auth";
import { useScopeRuns } from "@/app/dashboard/useScopeRuns";
import type { NavigationLandingProps } from "@/app/navigation/sections";
import { usePreview } from "@/app/preview/PreviewContext";
import { runLabel, withRunTitles } from "@/app/runs/runTitle";
import type { AssetSummary } from "@/app/types";
import { WorkbenchOperationState } from "@/components/workbench";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatRelative } from "@/lib/format";
import { formatBytes } from "@/lib/format-bytes";
import { ui } from "@/lib/ui-tokens";
import { assetCitationsQueryOptions } from "@/plugins/knowledge/queries";
import { CountBadge } from "./AssetLineage";
import { latestExecution } from "./AssetSections";
import { AssetKindIcon } from "./AssetTile";
import {
  type AssetBlock,
  type AssetGroup,
  type AssetGrouping,
  groupAssets,
  usersOf,
} from "./assetContext";
import { kindOfAsset } from "./assetKinds";
import { ImportAssetDialog } from "./ImportAssetDialog";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.regular,
    height: ui.glyph.regular,
  },
  menuPopover: {
    width: ui.column.identity,
  },
  detail: {
    flex: "1",
  },
  groupMenuIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  grid: {
    display: "grid",
    height: ui.row.small,
    width: "100%",
    gridTemplateColumns: `minmax(0,${ui.measure.medium}) ${ui.column.count} minmax(0,${ui.column.name}) minmax(0,${ui.column.name}) 1fr`,
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
    [ui.media.narrow]: {
      gridTemplateColumns: `minmax(0,1fr) ${ui.column.count}`,
    },
  },
  button: {
    paddingLeft: ui.row.spacious,
    [ui.media.narrow]: {
      paddingLeft: tokens.spacingHorizontalXXL,
    },
  },
  assetRowButton: {
    paddingLeft: tokens.spacingHorizontalXXL,
    [ui.media.narrow]: {
      paddingLeft: tokens.spacingHorizontalS,
    },
  },
  assetRowButton2: {
    backgroundColor: tokens.colorBrandBackground2,
  },
  row: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  caption: {
    textAlign: "right",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  assetRowRow: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
    [ui.media.narrow]: {
      display: "none",
    },
  },
  assetRowIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
  },
  assetRowDetail: {
    [ui.media.narrow]: {
      display: "none",
    },
  },
  blockHeadRow: {
    display: "flex",
    height: ui.row.small,
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    [ui.media.narrow]: {
      paddingLeft: tokens.spacingHorizontalS,
    },
  },
  identifier: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  blockHeadCaption: {
    flex: "none",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  blockHeadIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  h2: {
    marginTop: tokens.spacingVerticalM,
    display: "flex",
    height: ui.row.small,
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightMedium,
    "&:first-child": {
      marginTop: "0",
    },
  },
  groupHeadIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    color: tokens.colorNeutralForeground2,
  },
  groupHeadDetail: {
    fontWeight: tokens.fontWeightSemibold,
  },
  groupHeadCaption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  assets: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  assetsLandingRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  scrollArea: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalM,
    [ui.media.narrow]: {
      paddingInline: tokens.spacingHorizontalM,
    },
  },
  column: {
    display: "flex",
    flexDirection: "column",
  },
});

const GROUPINGS: { value: AssetGrouping; label: string }[] = [
  { value: "experiment", label: "Experiment" },
  { value: "project", label: "Project" },
  { value: "kind", label: "Kind" },
  { value: "none", label: "None" },
];

const GroupMenu = ({
  value,
  onChange,
}: {
  value: AssetGrouping;
  onChange: (value: AssetGrouping) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Menu>
      <Tooltip content={`Group by ${value}`} relationship="label">
        <MenuTrigger disableButtonEnhancement>
          <Button
            appearance="subtle"
            size="small"
            aria-label={`Group by ${value}`}
            icon={<GroupRegular className={layoutStyles.icon} />}
          />
        </MenuTrigger>
      </Tooltip>
      <MenuPopover className={layoutStyles.menuPopover}>
        <MenuList>
          {GROUPINGS.map((option) => (
            <MenuItem key={option.value} onClick={() => onChange(option.value)}>
              <span className={layoutStyles.detail}>{option.label}</span>
              {option.value === value ? (
                <CheckmarkRegular aria-hidden className={layoutStyles.groupMenuIcon} />
              ) : null}
            </MenuItem>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
};

interface RowProps {
  asset: AssetSummary;
  used: number;
  cited: number;
  indent: boolean;
  previewed: boolean;
  onPreview: (asset: AssetSummary) => void;
  onOpen: (asset: AssetSummary) => void;
}

const AssetRow = ({
  asset,
  used,
  cited,
  indent,
  previewed,
  onPreview,
  onOpen,
}: RowProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Button
      appearance="transparent"
      type="button"
      onClick={() => onPreview(asset)}
      onDoubleClick={() => onOpen(asset)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onOpen(asset);
        }
      }}
      className={mergeClasses(
        layoutStyles.grid,
        indent ? layoutStyles.button : layoutStyles.assetRowButton,
        previewed && layoutStyles.assetRowButton2,
      )}
    >
      <span className={layoutStyles.row}>
        <AssetKindIcon kind={kindOfAsset(asset)} />
        <span className={layoutStyles.label}>
          {asset.name}
          {asset.origin?.drift && ` · ${asset.origin.drift}`}
        </span>
      </span>
      <span className={layoutStyles.caption}>
        {asset.sizeBytes != null ? formatBytes(asset.sizeBytes) : "—"}
      </span>
      <span className={layoutStyles.assetRowRow}>
        {used ? (
          <>
            <BeakerRegular aria-hidden className={layoutStyles.assetRowIcon} />
            used by {used} run{used === 1 ? "" : "s"}
          </>
        ) : (
          "not used yet"
        )}
      </span>
      <span className={layoutStyles.assetRowRow}>
        {cited ? (
          <>
            <BookOpenRegular aria-hidden className={layoutStyles.assetRowIcon} />
            cited in {cited}
          </>
        ) : null}
      </span>
      <span className={layoutStyles.assetRowDetail} />
    </Button>
  );
};

const BlockHead = ({ block }: { block: AssetBlock }): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  if (block.run) {
    const attempt = latestExecution(block.run);
    return (
      <div className={layoutStyles.blockHeadRow}>
        <StatusIcon of={attempt ?? null} />
        <span className={layoutStyles.identifier}>{runLabel(block.run)}</span>
        <span className={layoutStyles.blockHeadCaption}>
          {[attempt?.executionId, formatRelative(attempt?.createdAt ?? block.run.createdAt)]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
    );
  }
  if (!block.source) return null;
  return (
    <div className={layoutStyles.blockHeadRow}>
      <LinkRegular aria-hidden className={layoutStyles.blockHeadIcon} />
      <span className={layoutStyles.identifier}>{block.source}</span>
    </div>
  );
};

const GroupHead = ({ group }: { group: AssetGroup }): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();
  return group.kind === "all" ? null : (
    <h2 className={layoutStyles.h2}>
      {group.kind === "imported" ? (
        <LinkRegular aria-hidden className={layoutStyles.groupHeadIcon} />
      ) : (
        <BeakerRegular aria-hidden className={layoutStyles.groupHeadIcon} />
      )}
      <span className={layoutStyles.groupHeadDetail}>{group.title}</span>
      {group.where ? <span className={layoutStyles.groupHeadCaption}>{group.where}</span> : null}
      <CountBadge count={group.count} />
    </h2>
  );
};

export const AssetsLanding = ({ snapshot, onRefresh }: NavigationLandingProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [grouping, setGrouping] = useState<AssetGrouping>("experiment");
  const [importOpen, setImportOpen] = useState(false);
  const { writeDeniedReason } = usePermissions();
  const preview = usePreview();
  const inventory = useScopeRuns({}, true);
  const runs = useMemo(() => withRunTitles(inventory.rows), [inventory.rows]);
  const assets = useMemo(
    () => [...new Map(snapshot.assets.map((asset) => [asset.id, asset])).values()],
    [snapshot.assets],
  );
  const groups = useMemo(
    () =>
      groupAssets(
        assets,
        runs,
        grouping,
        (id) => snapshot.projects.find((project) => project.id === id)?.name ?? id,
      ),
    [assets, runs, grouping, snapshot.projects],
  );
  const citations = useQueries({
    queries: assets.map((asset) => assetCitationsQueryOptions(asset.id)),
  });
  const cited = new Map(
    assets.map((asset, index) => [asset.id, citations[index]?.data?.length ?? 0]),
  );

  const onPreview = (asset: AssetSummary): void =>
    preview.preview({ kind: "asset", assetId: asset.id });
  const onOpen = (asset: AssetSummary): void => preview.open({ kind: "asset", assetId: asset.id });

  return (
    <section aria-label="Assets" className={layoutStyles.assets}>
      <WorkspaceDocumentActions>
        <div className={layoutStyles.assetsLandingRow}>
          <GroupMenu value={grouping} onChange={setGrouping} />
          <Button
            disabled={Boolean(writeDeniedReason) || snapshot.projects.length === 0}
            title={writeDeniedReason ?? undefined}
            onClick={() => setImportOpen(true)}
            appearance="primary"
            size="small"
          >
            Import asset
          </Button>
        </div>
      </WorkspaceDocumentActions>
      <div className={layoutStyles.scrollArea}>
        {assets.length === 0 ? (
          <WorkbenchOperationState
            kind="empty"
            title="No assets yet"
            action={
              <Button appearance="primary" onClick={() => setImportOpen(true)}>
                Import asset
              </Button>
            }
          />
        ) : (
          groups.map((group) => (
            <div key={group.key} className={layoutStyles.column}>
              <GroupHead group={group} />
              {group.blocks.map((block) => (
                <div key={block.key} className={layoutStyles.column}>
                  {group.kind === "all" ? null : <BlockHead block={block} />}
                  {block.assets.map((asset) => (
                    <AssetRow
                      key={asset.id}
                      asset={asset}
                      used={usersOf(asset.id, runs).length}
                      cited={cited.get(asset.id) ?? 0}
                      indent={group.kind !== "all" && Boolean(block.run || block.source)}
                      previewed={preview.isPreviewed({ kind: "asset", assetId: asset.id })}
                      onPreview={onPreview}
                      onOpen={onOpen}
                    />
                  ))}
                </div>
              ))}
            </div>
          ))
        )}
      </div>
      <ImportAssetDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        projects={snapshot.projects}
        onImported={onRefresh}
      />
    </section>
  );
};
