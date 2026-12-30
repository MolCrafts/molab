/** A terminal command in a code block, with a copy action. */
import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { CopyButton } from "@/app/components/entity";

const useLayoutStyles = makeStyles({
  block: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalS,
    paddingInline: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    minWidth: 0,
  },
  code: {
    flexGrow: 1,
    minWidth: 0,
    overflowX: "auto",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
});

export const CommandLine = ({
  command,
  label,
}: {
  command: string;
  label: string;
}): JSX.Element => {
  const styles = useLayoutStyles();
  return (
    <div className={styles.block}>
      <code className={styles.code}>{command}</code>
      <CopyButton value={command} label={label} />
    </div>
  );
};
