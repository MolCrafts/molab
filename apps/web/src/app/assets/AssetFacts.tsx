/** What an asset is, was made from and is used by: shared by the Assets tab's pane and its page. */

import { Body1, Link, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import {
  BookOpenRegular,
  CalendarRegular,
  FlowRegular,
  LinkRegular,
  NumberSymbolRegular,
  PlayCircleRegular,
  ShieldCheckmarkRegular,
} from "@fluentui/react-icons";
import { type JSX, type ReactNode, useState } from "react";
import { Fact, FactList, Muted } from "@/app/components/entity/view";
import { runLabel } from "@/app/runs/runTitle";
import type { WorkspaceRunRow } from "@/app/runs/types";
import type { AssetSummary } from "@/app/types";
import { formatDateTime, shortHash } from "@/lib/format";
import { ui } from "@/lib/ui-tokens";
import { AssetKindIcon } from "./AssetKindIcon";
import { producerOf } from "./assetContext";
import { kindOfAsset } from "./assetKinds";
import type { AssetDoc } from "./assetsModel";

const useStyles = makeStyles({
  mono: { fontFamily: tokens.fontFamilyMonospace, fontSize: tokens.fontSizeBase200 },
  row: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minHeight: ui.row.small,
    minWidth: 0,
  },
  link: {
    minWidth: 0,
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "left",
  },
  icon: { flexShrink: 0, fontSize: ui.glyph.regular, color: tokens.colorNeutralForeground3 },
  fields: {
    display: "grid",
    gridTemplateColumns: "minmax(0, auto) minmax(0, 1fr)",
    columnGap: tokens.spacingHorizontalL,
    margin: 0,
  },
  field: {
    margin: 0,
    lineHeight: ui.row.small,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  value: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
});

const DRIFT: Record<string, string> = {
  ok: "Unchanged since it was linked",
  changed: "Changed since it was linked",
  missing: "The linked file is missing",
};

export const AssetFacts = ({
  asset,
  run,
  digest,
  onOpenRun,
}: {
  asset: AssetSummary;
  run: WorkspaceRunRow | null;
  digest: string | null;
  onOpenRun: (run: WorkspaceRunRow) => void;
}): JSX.Element => {
  const styles = useStyles();
  const { origin } = asset;
  return (
    <FactList>
      <Fact icon={PlayCircleRegular} label="Made by run">
        {run && (
          <Link
            as="button"
            className={styles.link}
            title={runLabel(run)}
            onClick={() => onOpenRun(run)}
          >
            {runLabel(run)}
          </Link>
        )}
      </Fact>
      <Fact icon={FlowRegular} label="Task and attempt">
        {[origin?.task, origin?.executionId].filter(Boolean).join(", ")}
      </Fact>
      <Fact icon={LinkRegular} label={origin?.kind === "external" ? "Linked at" : "Imported from"}>
        {origin?.uri && <span title={origin.uri}>{origin.uri}</span>}
      </Fact>
      <Fact icon={ShieldCheckmarkRegular} label="Contents">
        {origin?.drift && (DRIFT[origin.drift] ?? origin.drift)}
      </Fact>
      <Fact icon={CalendarRegular} label="Created">
        Created {formatDateTime(asset.updatedAt)}
      </Fact>
      <Fact icon={NumberSymbolRegular} label="Digest">
        {digest && (
          <span className={styles.mono} title={digest}>
            {shortHash(digest)}
          </span>
        )}
      </Fact>
    </FactList>
  );
};

const LinkRow = ({
  icon,
  onClick,
  children,
}: {
  icon: JSX.Element;
  onClick: () => void;
  children: ReactNode;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.row}>
      {icon}
      <Link as="button" className={styles.link} onClick={onClick}>
        {children}
      </Link>
    </div>
  );
};

/** The files the producing run was given, the first few unless asked for all. */
export const MadeFrom = ({
  inputs,
  runs,
  onOpenAsset,
}: {
  inputs: readonly AssetSummary[];
  runs: readonly WorkspaceRunRow[];
  onOpenAsset: (assetId: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const [all, setAll] = useState(false);
  if (inputs.length === 0) return <Muted>No other asset.</Muted>;
  const shown = all ? inputs : inputs.slice(0, ui.list.short);
  return (
    <>
      {shown.map((input) => {
        const run = producerOf(input, runs);
        return (
          <LinkRow
            key={input.id}
            icon={<AssetKindIcon kind={kindOfAsset(input)} />}
            onClick={() => onOpenAsset(input.id)}
          >
            {run ? `${input.name}, ${runLabel(run)}` : input.name}
          </LinkRow>
        );
      })}
      {shown.length < inputs.length && (
        <div className={styles.row}>
          <Link as="button" onClick={() => setAll(true)}>
            {inputs.length - shown.length} more
          </Link>
        </div>
      )}
    </>
  );
};

export const UsedBy = ({
  docs,
  runs,
  onOpenDoc,
  onOpenRun,
}: {
  docs: readonly AssetDoc[];
  runs: readonly WorkspaceRunRow[];
  onOpenDoc: (path: string) => void;
  onOpenRun: (run: WorkspaceRunRow) => void;
}): JSX.Element => {
  const styles = useStyles();
  if (docs.length + runs.length === 0) return <Muted>Not used yet.</Muted>;
  return (
    <>
      {docs.map((doc) => (
        <LinkRow
          key={doc.path}
          icon={<BookOpenRegular aria-hidden className={styles.icon} />}
          onClick={() => onOpenDoc(doc.path)}
        >
          {doc.title}
        </LinkRow>
      ))}
      {runs.map((run) => (
        <LinkRow
          key={run.id}
          icon={<PlayCircleRegular aria-hidden className={styles.icon} />}
          onClick={() => onOpenRun(run)}
        >
          {runLabel(run)}
        </LinkRow>
      ))}
    </>
  );
};

/** A JSON object's fields, name and value. */
export const FieldList = ({
  fields,
}: {
  fields: readonly (readonly [string, string])[];
}): JSX.Element => {
  const styles = useStyles();
  return (
    <dl className={styles.fields}>
      {fields.map(([name, value]) => (
        <div key={name} style={{ display: "contents" }}>
          <dt className={styles.field}>
            <Body1>{name}</Body1>
          </dt>
          <dd className={mergeClasses(styles.field, styles.value)} title={value}>
            <Body1>{value}</Body1>
          </dd>
        </div>
      ))}
    </dl>
  );
};
