import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  unsaved: {
    marginLeft: tokens.spacingHorizontalXS,
    width: ui.marker.regular,
    height: ui.marker.regular,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralForeground1,
  },
  // A view's count is a quiet number after its name, "Assets 0" (frames 211:6742, 213:6558).
  caption: {
    marginLeft: tokens.spacingHorizontalSNudge,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground3,
  },
});

export function ViewLabel({
  label,
  count,
  dirty,
}: {
  label: string;
  count?: number;
  dirty?: boolean;
}): JSX.Element {
  const styles = useLayoutStyles();
  return (
    <>
      {label}
      {dirty && <span role="img" aria-label="Unsaved" className={styles.unsaved} />}
      {count === undefined ? null : <span className={styles.caption}>{count}</span>}
    </>
  );
}
