import { Badge, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import {
  attemptStatus,
  STATUS,
  type StatusBearer,
  type StatusKey,
  statusGlyphColor,
  statusSpec,
} from "@/app/status/vocabulary";

/**
 * The status chip and glyph (Foundations · Status: one glyph, one word, one
 * meaning). Every chip and glyph carries the same tooltip: the word, then its
 * meaning, word for word from the vocabulary.
 */

const useStyles = makeStyles({
  badge: {
    whiteSpace: "nowrap",
    flexShrink: 0,
    color: tokens.colorNeutralForeground1,
  },
  glyph: { flexShrink: 0, verticalAlign: "middle" },
  tipWord: { display: "block", fontWeight: tokens.fontWeightSemibold },
});

export interface StatusBadgeProps {
  /** A wire status word ("failed", "stopped", …) or a vocabulary key. */
  status?: string | null;
  /**
   * An attempt or run to read the status from instead: its server
   * `displayStatus`, else its status (a ZombieRun failure reads Interrupted).
   */
  of?: StatusBearer | null;
  /** How many runs the glyph stands for: the tooltip reads "Stopped · 5 runs". */
  count?: number;
}

const keyOf = ({ status, of }: StatusBadgeProps): StatusKey =>
  of !== undefined ? attemptStatus(of) : statusSpec(status).key;

/** The tooltip body: the word (with a run count, when given), then its meaning. */
export function StatusTip({ status, count }: { status: StatusKey; count?: number }): JSX.Element {
  const styles = useStyles();
  const { word, meaning } = STATUS[status];
  return (
    <span>
      <span className={styles.tipWord}>
        {count === undefined ? word : `${word} · ${count} ${count === 1 ? "run" : "runs"}`}
      </span>
      {meaning}
    </span>
  );
}

/** Glyph and word, 24 px tall, with the meaning as its tooltip. */
export function StatusBadge(props: StatusBadgeProps) {
  const styles = useStyles();
  const key = keyOf(props);
  const { word, glyph: Icon } = STATUS[key];
  return (
    <Tooltip content={<StatusTip status={key} />} relationship="description">
      <Badge
        className={styles.badge}
        aria-label={word}
        color="informative"
        appearance="outline"
        shape="rounded"
        size="large"
        icon={<Icon color={statusGlyphColor(key)} />}
      >
        {word}
      </Badge>
    </Tooltip>
  );
}

/** The glyph alone, named by its word, with the meaning as its tooltip. */
export function StatusIcon(props: StatusBadgeProps) {
  const styles = useStyles();
  const key = keyOf(props);
  const { word, glyph: Icon } = STATUS[key];
  return (
    <Tooltip content={<StatusTip status={key} count={props.count} />} relationship="description">
      <Icon role="img" aria-label={word} className={styles.glyph} color={statusGlyphColor(key)} />
    </Tooltip>
  );
}

/** The neutral Problem glyph: not a run state (permission denied, unreadable file). */
export function ProblemIcon({ detail }: { detail?: string }) {
  const styles = useStyles();
  const { word, meaning, glyph: Icon } = STATUS.problem;
  return (
    <Tooltip
      content={
        <span>
          <span className={styles.tipWord}>{word}</span>
          {detail ?? meaning}
        </span>
      }
      relationship="description"
    >
      <Icon
        role="img"
        aria-label={word}
        className={styles.glyph}
        color={statusGlyphColor("problem")}
      />
    </Tooltip>
  );
}
