import { makeStyles, tokens } from "@fluentui/react-components";

import type { JSX } from "react";

const useLayoutStyles = makeStyles({
  unsaved: {
    marginLeft: "4px",
    width: "8px",
    height: "8px",
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralForeground1,
  },
  caption: {
    marginLeft: "4px",
    minWidth: "16px",
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground3,
    paddingInline: "4px",
    textAlign: "center",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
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
      {count !== undefined ? <span className={styles.caption}>{count}</span> : null}
    </>
  );
}
