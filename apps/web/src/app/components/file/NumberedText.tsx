/**
 * A text file as numbered mono lines, error and warning lines in their colour.
 * A long file shows its tail, where an outcome is. `line` scrolls to a line;
 * `follow` keeps the end in sight as the text grows.
 */

import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { type JSX, useEffect, useMemo, useRef } from "react";
import { classifyLines } from "@/app/renderers/logLines";
import { ui } from "@/lib/ui-tokens";

const useStyles = makeStyles({
  scroll: {
    flexGrow: 1,
    minHeight: 0,
    overflow: "auto",
    paddingBlock: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalXXL,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  note: { paddingBottom: tokens.spacingVerticalXS, color: tokens.colorNeutralForeground3 },
  list: { minWidth: "max-content", margin: 0, padding: 0, listStyleType: "none" },
  line: { display: "flex", minHeight: ui.glyph.large, alignItems: "center", whiteSpace: "pre" },
  number: {
    flexShrink: 0,
    paddingRight: tokens.spacingHorizontalXL,
    userSelect: "none",
    color: tokens.colorNeutralForeground3,
  },
  error: { color: tokens.colorStatusDangerForeground1 },
  warning: { color: tokens.colorStatusWarningForeground1 },
  target: { backgroundColor: tokens.colorNeutralBackground1Selected },
});

/** The most lines drawn at once. */
export const MAX_LINES = ui.preview.logLines;

/** The file's lines, without the empty one after a final newline. */
export const textLines = (text: string): string[] => {
  const lines = text.split(/\r?\n/);
  return lines.at(-1) === "" ? lines.slice(0, -1) : lines;
};

export const NumberedText = ({
  text,
  line,
  follow = false,
}: {
  text: string;
  /** 1-based. */
  line?: number | null;
  follow?: boolean;
}): JSX.Element => {
  const styles = useStyles();
  const scroller = useRef<HTMLDivElement>(null);
  const { lines, kinds, offset } = useMemo(() => {
    const all = textLines(text);
    const from = Math.max(0, all.length - MAX_LINES);
    return { lines: all.slice(from), kinds: classifyLines(all).slice(from), offset: from };
  }, [text]);
  useEffect(() => {
    if (line) scroller.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView();
  }, [line]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new lines move the end.
  useEffect(() => {
    const element = scroller.current;
    if (follow && element) element.scrollTop = element.scrollHeight;
  }, [follow, lines]);
  const width = `${String(offset + lines.length).length}ch`;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area without controls needs focus to scroll by keyboard.
    <section ref={scroller} className={styles.scroll} aria-label="File text" tabIndex={0}>
      {offset > 0 && (
        <div className={styles.note}>
          Lines 1–{offset} are not shown; download the file to read them.
        </div>
      )}
      <ol className={styles.list}>
        {lines.map((content, index) => {
          const number = offset + index + 1;
          const kind = kinds[index] ?? null;
          return (
            <li
              key={number}
              aria-label={`Line ${number}${kind ? `, ${kind}` : ""}`}
              data-line={number}
              className={mergeClasses(styles.line, number === line && styles.target)}
            >
              <span aria-hidden className={styles.number}>
                <span style={{ display: "inline-block", minWidth: width }}>{number}</span>
              </span>
              <span className={kind ? styles[kind] : undefined}>{content || " "}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
