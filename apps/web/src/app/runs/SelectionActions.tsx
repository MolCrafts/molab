/**
 * The selection bar of a runs table: "3 selected", "Compare 3 in Metrics",
 * "Clear selection". Compare opens the runs' experiment's Metrics tab showing
 * only them (`openCompareInMetrics`). A selection that spans experiments, or
 * holds one run, keeps the button disabled with its reason beside it and as
 * its tooltip. No lifecycle verbs here: Resume lives on the run page.
 */
import { Button, Link, makeStyles, Tooltip, tokens } from "@fluentui/react-components";
import { InfoRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import {
  type ComparableRun,
  checkCompareSelection,
  useOpenCompareInMetrics,
} from "@/app/renderers/experiment/compareInMetrics";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  bar: {
    display: "flex",
    flex: "1",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXS,
    minWidth: "0",
  },
  count: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  reason: {
    display: "flex",
    flexBasis: "100%",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  reasonIcon: { flexShrink: "0", width: ui.glyph.regular, height: ui.glyph.regular },
  note: {
    marginInlineStart: "auto",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
});

export interface SelectionActionsProps {
  runs: readonly ComparableRun[];
  /** An experiment's name, for the refusal and the note ("All 3 from peo-gen0"). */
  experimentName: (experimentId: string) => string;
  onClear: () => void;
  /** Say which experiment's Metrics Compare opens: on a table that lists several. */
  showScope?: boolean;
}

export const SelectionActions = ({
  runs,
  experimentName,
  onClear,
  showScope = false,
}: SelectionActionsProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  const openCompare = useOpenCompareInMetrics();
  const check = checkCompareSelection(runs, experimentName);
  const label = `Compare ${runs.length} in Metrics`;
  return (
    <div className={layoutStyles.bar}>
      <span className={layoutStyles.count}>{runs.length} selected</span>
      {check.ok ? (
        <Button
          appearance="primary"
          size="small"
          onClick={() => openCompare(check.ref, check.runIds)}
        >
          {label}
        </Button>
      ) : (
        <Tooltip content={check.reason} relationship="description">
          <Button appearance="primary" size="small" disabledFocusable>
            {label}
          </Button>
        </Tooltip>
      )}
      <Link as="button" onClick={onClear}>
        Clear selection
      </Link>
      {showScope && check.ok ? (
        <span className={layoutStyles.note}>
          {runs.length === 2 ? "Both" : `All ${runs.length}`} from{" "}
          {experimentName(check.ref.experimentId)}; Compare opens its Metrics tab
        </span>
      ) : null}
      {!check.ok && runs.length > 1 ? (
        <span className={layoutStyles.reason}>
          <InfoRegular aria-hidden className={layoutStyles.reasonIcon} />
          {check.reason}
        </span>
      ) : null}
    </div>
  );
};
