/**
 * Needs attention (frame 211:6742; States "Needs attention · before and
 * after"): the open set — runs whose latest attempt failed or was interrupted
 * and that nobody marked resolved, even after a rerun superseded them. The
 * same set the tree badge and the status bar count. Runs a rerun superseded
 * group together with their rerun link; each row offers "Mark resolved", a
 * group "Mark N resolved". Resolving keeps the run's status glyph; "Show
 * resolved" lists them again with Undo.
 */
import {
  Button,
  Checkbox,
  Link,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { ChevronRight12Regular } from "@fluentui/react-icons";
import { type JSX, useMemo, useState } from "react";
import type { AttentionItem } from "@/app/renderers/project/overviewModel";
import type { WorkspaceRunRow } from "@/app/runs/types";
import { resolvedByLine } from "@/app/runs/useResolveRuns";
import { StatusIcon } from "@/components/workbench/StatusBadge";
import { formatRelative } from "@/lib/format";

const useStyles = makeStyles({
  root: { display: "grid", minWidth: 0 },
  head: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalS,
    paddingBlockEnd: tokens.spacingVerticalS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  title: {
    margin: 0,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  muted: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  links: {
    display: "inline-flex",
    gap: tokens.spacingHorizontalL,
    marginInlineStart: "auto",
    fontSize: tokens.fontSizeBase200,
  },
  list: { margin: 0, padding: 0, listStyle: "none" },
  row: {
    display: "grid",
    gridTemplateColumns: "24px 24px minmax(0, 1fr) auto",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    minHeight: "40px",
    paddingBlock: tokens.spacingVerticalXS,
    ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
  },
  groupRow: { gridTemplateColumns: "24px minmax(0, 1fr) auto", minHeight: "36px" },
  groupName: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold,
  },
  groupText: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  glyph: { display: "inline-flex", justifyContent: "center" },
  main: { display: "grid", minWidth: 0 },
  line: {
    display: "flex",
    alignItems: "baseline",
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
    whiteSpace: "nowrap",
  },
  experiment: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
  chevron: { alignSelf: "center", color: tokens.colorNeutralForeground3, flexShrink: 0 },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  job: {
    flexShrink: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  cause: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  actions: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: tokens.spacingHorizontalL,
    fontSize: tokens.fontSizeBase200,
  },
  rerun: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  clear: { paddingBlock: tokens.spacingVerticalM },
});

export interface NeedsAttentionProps {
  open: readonly AttentionItem[];
  resolved: readonly AttentionItem[];
  now: number;
  /** Writes are refused here (read-only workspace): the reason, shown on the buttons. */
  writeDeniedReason?: string | null;
  onResolve: (items: readonly AttentionItem[]) => Promise<void>;
  onReopen: (item: AttentionItem) => Promise<void>;
  onOpenRun: (run: WorkspaceRunRow, view?: string) => void;
  onOpenRerun: (item: AttentionItem) => void;
  onShowInRuns: () => void;
}

interface Group {
  key: string;
  title: string;
  note: string;
  items: readonly AttentionItem[];
}

export const NeedsAttention = ({
  open,
  resolved,
  now,
  writeDeniedReason,
  onResolve,
  onReopen,
  onOpenRun,
  onOpenRerun,
  onShowInRuns,
}: NeedsAttentionProps): JSX.Element => {
  const styles = useStyles();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [showResolved, setShowResolved] = useState(false);
  const [busy, setBusy] = useState(false);

  const groups = useMemo((): Group[] => {
    const superseded = open.filter((item) => item.rerun);
    const pending = open.filter((item) => !item.rerun);
    return [
      {
        key: "superseded",
        title: `${superseded.length} superseded by a rerun`,
        note: "Each has a completed rerun of the same system and kind.",
        items: superseded,
      },
      {
        key: "pending",
        title: `${pending.length} not rerun yet`,
        note: "Resume or rerun it from its run page.",
        items: pending,
      },
    ].filter((group) => group.items.length > 0);
  }, [open]);

  const resolve = async (items: readonly AttentionItem[]): Promise<void> => {
    setBusy(true);
    try {
      await onResolve(items);
      setSelected((previous) => {
        const next = new Set(previous);
        for (const item of items) next.delete(item.run.id);
        return next;
      });
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string, on: boolean): void =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const row = (item: AttentionItem, resolvedRow: boolean): JSX.Element => {
    const name = [item.label, item.jobId].filter(Boolean).join(" ");
    return (
      <li key={item.run.id} className={styles.row}>
        {resolvedRow ? (
          <span />
        ) : (
          <Checkbox
            aria-label={`Select ${name}`}
            checked={selected.has(item.run.id)}
            onChange={(_, data) => toggle(item.run.id, Boolean(data.checked))}
          />
        )}
        <span className={styles.glyph}>
          <StatusIcon status={item.status} />
        </span>
        <div className={styles.main}>
          <span className={styles.line}>
            <span className={styles.experiment}>{item.run.experimentName}</span>
            <ChevronRight12Regular aria-hidden className={styles.chevron} />
            <Link
              appearance="subtle"
              className={styles.label}
              onClick={() => onOpenRun(item.run)}
              title={`Open ${name}`}
            >
              {item.label}
            </Link>
            {item.jobId && <span className={styles.job}>{item.jobId}</span>}
          </span>
          <span className={styles.cause}>
            {resolvedRow
              ? `${item.run.resolution ? resolvedByLine(item.run.resolution, now) : `Resolved ${formatRelative(item.resolvedAt, now)}`}.`
              : item.cause}
          </span>
        </div>
        <div className={styles.actions}>
          {item.rerun && (
            <Link className={styles.rerun} onClick={() => onOpenRerun(item)}>
              <StatusIcon status={item.rerun.status} />
              Rerun {item.rerun.jobId}
              <ChevronRight12Regular aria-hidden />
            </Link>
          )}
          {item.status === "failed" && !resolvedRow && (
            <Link onClick={() => onOpenRun(item.run, "logs")}>Open log</Link>
          )}
          {resolvedRow ? (
            <Button
              size="small"
              disabled={busy || Boolean(writeDeniedReason)}
              title={writeDeniedReason ?? undefined}
              onClick={async () => {
                setBusy(true);
                try {
                  await onReopen(item);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Undo
            </Button>
          ) : (
            <Button
              size="small"
              disabled={busy || Boolean(writeDeniedReason)}
              title={writeDeniedReason ?? undefined}
              onClick={() => void resolve([item])}
            >
              Mark resolved
            </Button>
          )}
        </div>
      </li>
    );
  };

  const summary =
    resolved.length > 0
      ? `${open.length} open · ${resolved.length} resolved`
      : `${open.length} open`;

  return (
    <section aria-labelledby="needs-attention" className={styles.root}>
      <div className={styles.head}>
        <h2 id="needs-attention" className={styles.title}>
          Needs attention
        </h2>
        <span className={styles.muted}>{summary}</span>
        <span className={styles.links}>
          {resolved.length > 0 && (
            <Link onClick={() => setShowResolved((value) => !value)}>
              {showResolved ? "Hide resolved" : "Show resolved"}
            </Link>
          )}
          <Link onClick={onShowInRuns}>Show in Runs</Link>
        </span>
      </div>
      {open.length === 0 && !showResolved ? (
        <p className={mergeClasses(styles.muted, styles.clear)}>
          {resolved.length > 0
            ? "Everything that failed or was interrupted is resolved."
            : "Nothing failed or was interrupted."}
        </p>
      ) : null}
      {groups.map((group) => {
        const picked = group.items.filter((item) => selected.has(item.run.id));
        const all = picked.length === group.items.length;
        const target = picked.length > 0 ? picked : group.items;
        return (
          <ul key={group.key} className={styles.list} aria-label={group.title}>
            <li className={mergeClasses(styles.row, styles.groupRow)}>
              <Checkbox
                aria-label={`Select all ${group.title}`}
                checked={all ? true : picked.length > 0 ? "mixed" : false}
                onChange={(_, data) =>
                  setSelected((previous) => {
                    const next = new Set(previous);
                    for (const item of group.items)
                      if (data.checked === true) next.add(item.run.id);
                      else next.delete(item.run.id);
                    return next;
                  })
                }
              />
              <span className={styles.groupText}>
                <span className={styles.groupName}>{group.title}</span>
                <span className={styles.muted}>{group.note}</span>
              </span>
              <Button
                size="small"
                disabled={busy || Boolean(writeDeniedReason)}
                title={writeDeniedReason ?? undefined}
                onClick={() => void resolve(target)}
              >
                Mark {target.length} resolved
              </Button>
            </li>
            {group.items.map((item) => row(item, false))}
          </ul>
        );
      })}
      {showResolved && resolved.length > 0 && (
        <ul className={styles.list} aria-label="Resolved">
          {resolved.map((item) => row(item, true))}
        </ul>
      )}
    </section>
  );
};
