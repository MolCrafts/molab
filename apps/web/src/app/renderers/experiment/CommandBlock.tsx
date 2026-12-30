/** Code to copy: a monospace block (the one grey surface the design keeps) with a copy control. */
import { Button, makeStyles, mergeClasses, Tooltip, tokens } from "@fluentui/react-components";
import { CopyRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { toast } from "@/components/ui/toast";

const useStyles = makeStyles({
  block: {
    position: "relative",
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
    margin: "0",
    paddingBlock: tokens.spacingVerticalM,
    paddingInlineStart: tokens.spacingHorizontalL,
    paddingInlineEnd: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  code: { flex: "1", minWidth: "0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  plain: { paddingInlineEnd: tokens.spacingHorizontalL },
});

export const copyText = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied");
  } catch {
    toast.error("Could not copy.", "The browser refused the clipboard.");
  }
};

export const CommandBlock = ({
  code,
  copyButton = true,
}: {
  code: string;
  /** False when a Copy button sits below the block instead. */
  copyButton?: boolean;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <pre className={mergeClasses(styles.block, !copyButton && styles.plain)}>
      <code className={styles.code}>{code}</code>
      {copyButton ? (
        <Tooltip content="Copy" relationship="label">
          <Button
            appearance="subtle"
            size="small"
            icon={<CopyRegular />}
            onClick={() => void copyText(code)}
          />
        </Tooltip>
      ) : null}
    </pre>
  );
};
