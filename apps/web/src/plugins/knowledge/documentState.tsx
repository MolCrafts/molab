/** How far a document's claim or task is: its verdict, else its status, as one mark and one word. */

import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import {
  CheckmarkCircleRegular,
  CircleHintRegular,
  DismissCircleRegular,
} from "@fluentui/react-icons";
import type { JSX } from "react";
import type { NoteSummary } from "@/api/generated/models/NoteSummary";
import { ui } from "@/lib/ui-tokens";

export const documentState = (doc: Pick<NoteSummary, "verdict" | "status">): string | null =>
  doc.verdict || doc.status || null;

const SETTLED: ReadonlySet<string> = new Set(["supported", "met", "made", "done", "active"]);
const FAILED: ReadonlySet<string> = new Set(["refuted", "missed"]);

export const stateWord = (state: string): string => state.charAt(0).toUpperCase() + state.slice(1);

const useStyles = makeStyles({
  mark: { flexShrink: 0, fontSize: ui.glyph.regular },
  settled: { color: tokens.colorStatusSuccessForeground1 },
  failed: { color: tokens.colorStatusDangerForeground1 },
  open: { color: tokens.colorNeutralForeground3 },
  cell: {
    display: "inline-flex",
    verticalAlign: "middle",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalSNudge,
  },
});

/** The mark alone; its word is the accessible name. */
export const StateMark = ({ state }: { state: string | null }): JSX.Element | null => {
  const styles = useStyles();
  if (!state) return null;
  const [Icon, tone] = SETTLED.has(state)
    ? [CheckmarkCircleRegular, styles.settled]
    : FAILED.has(state)
      ? [DismissCircleRegular, styles.failed]
      : [CircleHintRegular, styles.open];
  return (
    <span role="img" aria-label={stateWord(state)} title={stateWord(state)} className={styles.cell}>
      <Icon className={mergeClasses(styles.mark, tone)} />
    </span>
  );
};

/** The mark and its word, for a table cell. */
export const StateCell = ({ state }: { state: string | null }): JSX.Element | null => {
  const styles = useStyles();
  if (!state) return null;
  return (
    <span className={styles.cell}>
      <StateMark state={state} />
      {stateWord(state)}
    </span>
  );
};
