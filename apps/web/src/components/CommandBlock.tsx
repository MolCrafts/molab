/**
 * A shell command to copy: monospace on the code fill (#f5f5f5 / theme
 * equivalent), with an icon-only Copy button at the right (States board,
 * "Project · no experiments", "Project · Assets, empty").
 */
import { Button, makeStyles, mergeClasses, Tooltip, tokens } from "@fluentui/react-components";
import { CopyRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { toast } from "@/components/ui/toast";

const useStyles = makeStyles({
  block: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
    paddingBlock: tokens.spacingVerticalXS,
    paddingInlineStart: tokens.spacingHorizontalM,
    paddingInlineEnd: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  code: {
    flex: "1 1 auto",
    minWidth: 0,
    overflowX: "auto",
    whiteSpace: "pre",
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
});

export interface CommandBlockProps {
  command: string;
  /** What the toast says was copied; defaults to "command". */
  what?: string;
  className?: string;
}

export const CommandBlock = ({
  command,
  what = "command",
  className,
}: CommandBlockProps): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={mergeClasses(styles.block, className)}>
      <code className={styles.code}>{command}</code>
      <Tooltip content={`Copy ${what}`} relationship="label">
        <Button
          appearance="subtle"
          icon={<CopyRegular />}
          onClick={() => {
            void navigator.clipboard?.writeText(command);
            toast(`Copied ${what}`);
          }}
        />
      </Tooltip>
    </div>
  );
};
