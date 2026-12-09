import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { ShortcutHint } from "@/app/shell/ShortcutHint";
import { SHORTCUTS } from "./keys";

const HINTS: ReadonlyArray<{ label: string; keys: () => string }> = [
  { label: "Go to", keys: SHORTCUTS.goTo },
  { label: "Commands", keys: SHORTCUTS.commands },
];

const useStyles = makeStyles({
  center: { height: "100%", display: "grid", placeItems: "center" },
  hints: { display: "grid", gap: tokens.spacingVerticalS },
  row: { display: "flex", justifyContent: "space-between", gap: tokens.spacingHorizontalL },
});
export const Watermark = (): JSX.Element => {
  const styles = useStyles();
  return (
    <div className={styles.center}>
      <dl className={styles.hints}>
        {HINTS.map((hint) => (
          <div key={hint.label} className={styles.row}>
            <dt>{hint.label}</dt>
            <dd>
              <ShortcutHint shortcut={hint.keys()} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
