import { makeStyles, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  chord: {
    display: "inline-flex",
    gap: tokens.spacingHorizontalXXS,
    fontFamily: tokens.fontFamilyBase,
    color: tokens.colorNeutralForeground2,
  },
  key: {
    paddingInline: tokens.spacingHorizontalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `${ui.marker.hairline} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusSmall,
  },
});

export function ShortcutHint({ shortcut }: { shortcut: string }) {
  const styles = useStyles();
  return (
    <kbd className={styles.chord} aria-label={shortcut}>
      {shortcut.split("+").map((key) => (
        <span className={styles.key} key={key}>
          {key}
        </span>
      ))}
    </kbd>
  );
}
