/** Assets in groups that open, with a checkbox per file, per group and for all. */

import {
  Body1,
  Body1Strong,
  Button,
  Checkbox,
  Link,
  makeStyles,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  BookOpenRegular,
  ChevronDownRegular,
  ChevronRightRegular,
  type FluentIcon,
  PlayCircleRegular,
} from "@fluentui/react-icons";
import { Fragment, type JSX, useState } from "react";
import { Muted } from "@/app/components/entity/view";
import { formatDateTime } from "@/lib/format";
import { formatBytes } from "@/lib/format-bytes";
import { ui } from "@/lib/ui-tokens";
import { AssetKindIcon } from "./AssetKindIcon";
import { type AssetGroupBy, type AssetRow, type AssetRowGroup, summaryOf } from "./assetsModel";

const useStyles = makeStyles({
  scroll: {
    flexGrow: 1,
    minHeight: 0,
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalL,
  },
  head: { position: "sticky", top: 0, zIndex: 1, backgroundColor: tokens.colorNeutralBackground1 },
  check: { width: ui.row.medium },
  name: { width: ui.ratio.third },
  row: { cursor: "pointer" },
  right: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  rightHead: { "& > *": { justifyContent: "flex-end" } },
  group: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalSNudge,
    whiteSpace: "nowrap",
  },
  member: {
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalSNudge,
    paddingLeft: ui.row.touch,
    minWidth: 0,
    whiteSpace: "nowrap",
  },
  label: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textAlign: "left",
  },
  uses: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    marginLeft: tokens.spacingHorizontalM,
  },
});

/** Rows of one open group drawn before asking for the rest. */
const GROUP_ROWS = 100;

const Uses = ({
  icon: Icon,
  count,
  noun,
}: {
  icon: FluentIcon;
  count: number;
  noun: string;
}): JSX.Element | null => {
  const styles = useStyles();
  if (count === 0) return null;
  return (
    <Tooltip content={`Used by ${count} ${noun}${count === 1 ? "" : "s"}`} relationship="label">
      <span role="img" className={styles.uses}>
        <Icon fontSize={ui.icon.regular} />
        <Body1>{count}</Body1>
      </span>
    </Tooltip>
  );
};

export interface AssetsTableProps {
  groups: readonly AssetRowGroup[];
  groupBy: AssetGroupBy;
  /** Off where the page or the group rows already say it. */
  showExperiment: boolean;
  /** The asset whose details are shown. */
  picked: string | null;
  onPick: (assetId: string) => void;
  selected: ReadonlySet<string>;
  onSelect: (assetIds: readonly string[], on: boolean) => void;
}

const ids = (rows: readonly AssetRow[]): string[] => rows.map((row) => row.asset.id);

export const AssetsTable = ({
  groups,
  groupBy,
  showExperiment,
  picked,
  onPick,
  selected,
  onSelect,
}: AssetsTableProps): JSX.Element => {
  const styles = useStyles();
  // The first group starts open: a list of closed groups hides that they open.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(() => new Set());
  const [whole, setWhole] = useState<ReadonlySet<string>>(() => new Set());
  const isOpen = (key: string): boolean => toggled.has(key) !== (key === groups[0]?.key);
  const toggle = (key: string): void =>
    setToggled(
      (current) =>
        new Set(current.has(key) ? [...current].filter((k) => k !== key) : [...current, key]),
    );
  const checkedOf = (rows: readonly AssetRow[]): boolean | "mixed" => {
    const count = rows.filter((row) => selected.has(row.asset.id)).length;
    return count === 0 ? false : count === rows.length || "mixed";
  };
  const all = groups.flatMap((group) => group.rows);
  const columns = 6 + Number(showExperiment);

  const memberRow = (row: AssetRow): JSX.Element => {
    const { asset } = row;
    const on = asset.id === picked;
    return (
      <TableRow
        key={asset.id}
        className={styles.row}
        appearance={on ? "brand" : "none"}
        aria-selected={on}
        onClick={() => onPick(asset.id)}
      >
        <TableCell onClick={(event) => event.stopPropagation()}>
          <Checkbox
            aria-label={`Select ${asset.name}, ${row.label}`}
            checked={selected.has(asset.id)}
            onChange={(_, { checked }) => onSelect([asset.id], checked === true)}
          />
        </TableCell>
        <TableCell>
          <span className={styles.member}>
            {groupBy !== "name" && <AssetKindIcon kind={row.kind} />}
            <Link as="button" appearance="subtle" className={styles.label} title={row.label}>
              {groupBy === "name" ? row.label : asset.name}
            </Link>
            {groupBy !== "name" && groupBy !== "run" && <Muted>{row.label}</Muted>}
          </span>
        </TableCell>
        {showExperiment && <TableCell>{row.experiment}</TableCell>}
        <TableCell>{row.task}</TableCell>
        <TableCell className={styles.right}>
          <Uses icon={BookOpenRegular} count={row.docs.length} noun="document" />
          <Uses icon={PlayCircleRegular} count={row.runs.length} noun="run" />
        </TableCell>
        <TableCell className={styles.right}>{formatBytes(asset.sizeBytes)}</TableCell>
        <TableCell className={styles.right}>{formatDateTime(asset.updatedAt)}</TableCell>
      </TableRow>
    );
  };

  return (
    <div className={styles.scroll}>
      <Table size="small" aria-label="Assets">
        <TableHeader className={styles.head}>
          <TableRow>
            <TableHeaderCell className={styles.check}>
              <Checkbox
                aria-label="Select all"
                checked={checkedOf(all)}
                onChange={(_, { checked }) => onSelect(ids(all), checked === true)}
              />
            </TableHeaderCell>
            <TableHeaderCell className={styles.name}>
              <Muted>Name</Muted>
            </TableHeaderCell>
            {showExperiment && (
              <TableHeaderCell>
                <Muted>Experiment</Muted>
              </TableHeaderCell>
            )}
            <TableHeaderCell>
              <Muted>Made by</Muted>
            </TableHeaderCell>
            {["Used by", "Size", "Created"].map((label) => (
              <TableHeaderCell key={label} className={styles.rightHead}>
                <Muted>{label}</Muted>
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map(({ key, rows, size, created }) => {
            const open = isOpen(key);
            const first = rows[0];
            const shown = whole.has(key) ? rows : rows.slice(0, GROUP_ROWS);
            return (
              <Fragment key={key}>
                <TableRow className={styles.row} onClick={() => toggle(key)}>
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select every ${key}`}
                      checked={checkedOf(rows)}
                      onChange={(_, { checked }) => onSelect(ids(rows), checked === true)}
                    />
                  </TableCell>
                  <TableCell>
                    <span className={styles.group}>
                      <Tooltip content={open ? `Close ${key}` : `Open ${key}`} relationship="label">
                        <Button
                          size="small"
                          appearance="transparent"
                          aria-expanded={open}
                          icon={open ? <ChevronDownRegular /> : <ChevronRightRegular />}
                        />
                      </Tooltip>
                      {groupBy === "name" && first && <AssetKindIcon kind={first.kind} />}
                      <Body1Strong>{key}</Body1Strong>
                      <Muted>{rows.length}</Muted>
                    </span>
                  </TableCell>
                  {showExperiment && (
                    <TableCell>
                      <Muted>
                        {summaryOf(
                          rows.map((row) => row.experiment),
                          "experiments",
                        )}
                      </Muted>
                    </TableCell>
                  )}
                  <TableCell>
                    <Muted>
                      {summaryOf(
                        rows.map((row) => row.task),
                        "tasks",
                      )}
                    </Muted>
                  </TableCell>
                  <TableCell />
                  <TableCell className={styles.right}>
                    <Muted>{formatBytes(size)}</Muted>
                  </TableCell>
                  <TableCell className={styles.right}>
                    <Muted>{formatDateTime(created)}</Muted>
                  </TableCell>
                </TableRow>
                {open && shown.map(memberRow)}
                {open && shown.length < rows.length && (
                  <TableRow>
                    <TableCell colSpan={columns}>
                      <span className={styles.member}>
                        <Link
                          as="button"
                          onClick={() => setWhole((current) => new Set([...current, key]))}
                        >
                          {rows.length - shown.length} more
                        </Link>
                      </span>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};
