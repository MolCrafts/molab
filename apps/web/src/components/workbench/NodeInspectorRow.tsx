import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX, ReactNode } from "react";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";

const useStyles = makeStyles({
  row: {
    ...workbenchLayout.propertyGrid,
    gap: tokens.spacingHorizontalS,
    overflowWrap: "anywhere",
  },
  value: { fontVariantNumeric: "tabular-nums" },
});

export interface NodeInspectorRowProps {
  label: string;
  value: ReactNode;
  mono?: boolean;
}

export const NodeInspectorRow = ({ label, value, mono }: NodeInspectorRowProps): JSX.Element => {
  const styles = useStyles();
  return (
    <dl className={styles.row}>
      <dt>{label}</dt>
      <dd className={styles.value}>{mono ? <code>{value}</code> : value}</dd>
    </dl>
  );
};
