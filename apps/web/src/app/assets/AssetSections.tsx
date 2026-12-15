import {
  Button,
  makeStyles,
  mergeClasses,
  SkeletonItem,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  BookOpenRegular,
  CopyRegular,
  DismissRegular,
  LinkRegular,
  OpenRegular,
} from "@fluentui/react-icons";
import type { JSX, ReactNode } from "react";
import type { EntityBacklinkRow } from "@/api/generated/models/EntityBacklinkRow";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { formatParameterValue } from "@/app/runs/runTitle";
import type { WorkspaceExecutionRow, WorkspaceRunRow } from "@/app/runs/types";
import type { AssetSummary } from "@/app/types";
import { toast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/workbench/StatusBadge";

import { formatDateTime } from "@/lib/datetime";
import { formatBytes } from "@/lib/format-bytes";
import { formatRelative } from "@/lib/format-time";
import { CountBadge } from "./AssetLineage";
import { ASSET_KIND_META, kindOfAsset } from "./assetKinds";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    borderTopStyle: "solid",
    borderTopWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalM,
    "&:first-child": {
      borderTopStyle: "solid",
      borderTopWidth: "0",
    },
  },
  h3: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground2,
  },
  row: {
    display: "flex",
    minHeight: "1.75rem",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  text: {
    width: "80px",
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  factRow: {
    display: "flex",
    minWidth: "0",
    flex: "1",
    alignItems: "center",
  },
  copyValueRow: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: "4px",
  },
  identifier: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  icon: workbenchLayout.compactIcon,
  paramChipRow: {
    display: "inline-flex",
    height: "24px",
    alignItems: "center",
    gap: "4px",
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  paramChipText: {
    color: tokens.colorNeutralForeground2,
  },
  paramChipIdentifier: {
    fontFamily: tokens.fontFamilyMonospace,
  },
  paramsRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px",
  },
  caption: workbenchLayout.metadata,
  aside: {
    display: "flex",
    minHeight: "0",
    width: "320px",
    flex: "none",
    flexDirection: "column",
    borderLeftStyle: "solid",
    borderLeftWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  detailsPanelAside: {
    "@media (width < 48rem)": {
      position: "absolute",
      insetInline: "0",
      bottom: "0",
      zIndex: "20",
      maxHeight: "70%",
      width: "100%",
      borderTopStyle: "solid",
      borderTopWidth: "1px",
      borderLeftStyle: "solid",
      borderLeftWidth: "0",
      boxShadow: tokens.shadow16,
    },
  },
  detailsPanelRow: {
    display: "flex",
    height: "36px",
    flex: "none",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingRight: "4px",
    paddingLeft: tokens.spacingHorizontalM,
  },
  label: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightMedium,
  },
  scrollArea: workbenchLayout.panelScroll,
  loadingCitations: {
    height: "1.75rem",
    width: "100%",
  },
  assetDetailsRow: {
    display: "flex",
    minHeight: "1.75rem",
    width: "100%",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  assetDetailsIcon: {
    width: "0.875rem",
    height: "0.875rem",
    flex: "none",
    color: tokens.colorNeutralForeground2,
  },
  assetDetailsLabel: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  assetDetailsCaption: {
    flex: "none",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runDetailsRow: workbenchLayout.inlineDetails,
  runDetailsIdentifier: workbenchLayout.identifier,
  runDetailsLabel: workbenchLayout.truncatedLabel,
  runDetailsRow2: {
    display: "flex",
    minHeight: "1.75rem",
    alignItems: "center",
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  importDetailsRow: {
    display: "flex",
    minWidth: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
});

export const latestExecution = (run: WorkspaceRunRow): WorkspaceExecutionRow | null =>
  [...run.executions].sort((left, right) => left.createdAt.localeCompare(right.createdAt)).at(-1) ??
  null;

export const copyText = (text: string, what: string): void => {
  void navigator.clipboard
    .writeText(text)
    .then(() => toast(`Copied ${what}`))
    .catch(() => toast(`Could not copy ${what}`));
};

// ── parts ────────────────────────────────────────────────────────────────

const Group = ({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <section className={layoutStyles.column}>
      <h3 className={layoutStyles.h3}>
        {title}
        {count !== undefined ? <CountBadge count={count} /> : null}
      </h3>
      {children}
    </section>
  );
};

const Fact = ({ label, children }: { label: string; children: ReactNode }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <div className={layoutStyles.row}>
      <span className={layoutStyles.text}>{label}</span>
      <span className={layoutStyles.factRow}>{children}</span>
    </div>
  );
};

const CopyValue = ({
  value,
  shown,
  what,
}: {
  value: string;
  shown?: string;
  what: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span className={layoutStyles.copyValueRow} title={value}>
      <span className={layoutStyles.identifier}>{shown ?? value}</span>
      <Tooltip content={`Copy ${what}`} relationship="label">
        <Button
          onClick={() => copyText(value, what)}
          appearance="subtle"
          size="small"
          aria-label={`Copy ${what}`}
          icon={<CopyRegular className={layoutStyles.icon} />}
        />
      </Tooltip>
    </span>
  );
};

const ParamChip = ({ name, value }: { name: string; value: unknown }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span className={layoutStyles.paramChipRow}>
      <span className={layoutStyles.paramChipText}>{name}</span>
      <span className={layoutStyles.paramChipIdentifier}>{formatParameterValue(name, value)}</span>
    </span>
  );
};

const Params = ({ parameters }: { parameters: Record<string, unknown> }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const entries = Object.entries(parameters);
  return entries.length ? (
    <span className={layoutStyles.paramsRow}>
      {entries.map(([name, value]) => (
        <ParamChip key={name} name={name} value={value} />
      ))}
    </span>
  ) : (
    <span className={layoutStyles.caption}>No parameters.</span>
  );
};

const shortDigest = (digest: string): string => {
  const [algo, hex = ""] = digest.split(":");
  return hex.length > 12 ? `${algo}:${hex.slice(0, 8)}…${hex.slice(-4)}` : digest;
};

// ── the panel frame ──────────────────────────────────────────────────────

export const DetailsPanel = ({
  title,
  icon,
  onOpen,
  openLabel,
  onClose,
  children,
}: {
  title: string;
  icon: ReactNode;
  onOpen?: () => void;
  openLabel?: string;
  onClose: () => void;
  children: ReactNode;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <aside
      aria-label={`${title} details`}
      className={mergeClasses(layoutStyles.aside, layoutStyles.detailsPanelAside)}
    >
      <div className={layoutStyles.detailsPanelRow}>
        {icon}
        <span className={layoutStyles.label} title={title}>
          {title}
        </span>
        {onOpen ? (
          <Tooltip content={openLabel ?? "Open"} relationship="label">
            <Button
              onClick={onOpen}
              appearance="subtle"
              size="small"
              aria-label={openLabel ?? "Open"}
              icon={<OpenRegular className={layoutStyles.icon} />}
            />
          </Tooltip>
        ) : null}
        <Tooltip content="Close details" relationship="label">
          <Button
            onClick={onClose}
            appearance="subtle"
            size="small"
            aria-label="Close details"
            icon={<DismissRegular className={layoutStyles.icon} />}
          />
        </Tooltip>
      </div>
      <div className={layoutStyles.scrollArea}>{children}</div>
    </aside>
  );
};

// ── bodies ───────────────────────────────────────────────────────────────

/** This asset: the file facts and the documents that cite it. */
export const AssetDetails = ({
  asset,
  reference,
  digest,
  file,
  registered,
  citations,
  citationsLoading,
  onOpenCitation,
}: {
  asset: AssetSummary;
  reference: string | null;
  digest: string | null;
  file: string | null;
  registered: string;
  citations: EntityBacklinkRow[];
  citationsLoading: boolean;
  onOpenCitation: (path: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <>
      <Group title="File">
        <Fact label="Kind">{ASSET_KIND_META[kindOfAsset(asset)].label}</Fact>
        {asset.sizeBytes != null ? <Fact label="Size">{formatBytes(asset.sizeBytes)}</Fact> : null}
        {asset.mediaType ? (
          <Fact label="Type">
            <span className={layoutStyles.identifier}>{asset.mediaType}</span>
          </Fact>
        ) : null}
        {reference ? (
          <Fact label="Ref">
            <CopyValue value={reference} what="ref" />
          </Fact>
        ) : null}
        {digest ? (
          <Fact label="Content">
            <CopyValue value={digest} shown={shortDigest(digest)} what="content hash" />
          </Fact>
        ) : null}
        {file ? (
          <Fact label="File">
            <CopyValue value={file} what="file name" />
          </Fact>
        ) : null}
        <Fact label="Registered">
          <span title={formatDateTime(registered)}>{formatRelative(registered)}</span>
        </Fact>
      </Group>
      <Group title="Cited in" count={citations.length}>
        {citationsLoading ? (
          <SkeletonItem
            role="status"
            aria-label="Loading citations"
            className={layoutStyles.loadingCitations}
          />
        ) : citations.length === 0 ? (
          <p className={layoutStyles.caption}>No knowledge document cites it.</p>
        ) : (
          citations.map((row) => (
            <Button
              appearance="transparent"
              key={row.path}
              type="button"
              onClick={() => onOpenCitation(row.path)}
              title={`${row.role} · ${row.path}`}
              className={layoutStyles.assetDetailsRow}
            >
              <BookOpenRegular aria-hidden className={layoutStyles.assetDetailsIcon} />
              <span className={layoutStyles.assetDetailsLabel}>{row.title}</span>
              <span className={layoutStyles.assetDetailsCaption}>{row.cls}</span>
            </Button>
          ))
        )}
      </Group>
    </>
  );
};

/** A run on the lineage: the producer (with its attempt and task) or a run that uses it. */
export const RunDetails = ({
  run,
  executionId,
  task,
  inputs,
  onPickInput,
}: {
  run: WorkspaceRunRow;
  /** The attempt that registered the asset (the producer); the latest otherwise. */
  executionId?: string | null;
  task?: string | null;
  inputs?: AssetSummary[];
  onPickInput?: (asset: AssetSummary) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const attempt =
    (executionId ? run.executions.find((item) => item.executionId === executionId) : null) ??
    latestExecution(run);
  const when = attempt?.finishedAt ?? attempt?.createdAt ?? run.createdAt;
  return (
    <>
      <Group title="Attempt">
        <Fact label="Status">
          <span className={layoutStyles.runDetailsRow}>
            <StatusBadge status={attempt?.status ?? null} />
            {attempt?.status ?? "not started"}
          </span>
        </Fact>
        {attempt ? (
          <Fact label="Attempt">
            <span className={layoutStyles.runDetailsIdentifier}>{attempt.executionId}</span>
          </Fact>
        ) : null}
        {task ? (
          <Fact label="Task">
            <span className={layoutStyles.runDetailsIdentifier}>{task}</span>
          </Fact>
        ) : null}
        <Fact label="When">
          <span title={formatDateTime(when)}>{formatRelative(when)}</span>
        </Fact>
      </Group>
      <Group title="Parameters">
        <Params parameters={run.parameters} />
      </Group>
      <Group title="Where">
        <Fact label="Experiment">
          <span className={layoutStyles.runDetailsLabel}>
            {run.experimentName || run.experimentId}
          </span>
        </Fact>
        <Fact label="Project">
          <span className={layoutStyles.runDetailsLabel}>{run.projectName || run.projectId}</span>
        </Fact>
      </Group>
      {inputs?.length ? (
        <Group title="Inputs" count={inputs.length}>
          {inputs.map((input) => (
            <Button
              appearance="transparent"
              key={input.id}
              type="button"
              onClick={() => onPickInput?.(input)}
              className={layoutStyles.runDetailsRow2}
            >
              {input.name}
            </Button>
          ))}
        </Group>
      ) : null}
    </>
  );
};

/** Another asset on the lineage (an input of the producer). */
export const InputDetails = ({ asset }: { asset: AssetSummary }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Group title="Asset">
      <Fact label="Kind">{ASSET_KIND_META[kindOfAsset(asset)].label}</Fact>
      {asset.sizeBytes != null ? <Fact label="Size">{formatBytes(asset.sizeBytes)}</Fact> : null}
      <Fact label="From">
        <span className={layoutStyles.runDetailsLabel}>
          {asset.origin?.kind === "execution"
            ? `run ${asset.origin.runId ?? "?"}`
            : asset.origin?.uri || "imported"}
        </span>
      </Fact>
      {asset.origin?.drift && <Fact label="Drift">{asset.origin.drift}</Fact>}
      <Fact label="Registered">{formatRelative(asset.updatedAt)}</Fact>
    </Group>
  );
};

/** The import source, in the producer's place. */
export const ImportDetails = ({ asset }: { asset: AssetSummary }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Group title={asset.origin?.kind === "external" ? "Linked at" : "Imported from"}>
      <span className={layoutStyles.importDetailsRow}>
        <LinkRegular aria-hidden className={layoutStyles.assetDetailsIcon} />
        {asset.origin?.uri ? (
          <CopyValue value={asset.origin.uri} what="source" />
        ) : (
          <span className={layoutStyles.caption}>Not recorded</span>
        )}
      </span>
      {asset.origin?.drift && <Fact label="Drift">{asset.origin.drift}</Fact>}
      <Fact label={asset.origin?.kind === "external" ? "Linked" : "Imported"}>
        {formatRelative(asset.updatedAt)}
      </Fact>
    </Group>
  );
};
