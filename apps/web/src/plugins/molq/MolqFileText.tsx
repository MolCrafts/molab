import { makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * A scheduler file (submit script, stdout, stderr) as the Logs view draws a
 * log: mono, numbered lines, error and warning lines in their colour. A long
 * file shows its tail — where a job's outcome is — and the editor has the rest.
 */

import { type JSX, useMemo } from "react";
import { classifyLines } from "@/app/renderers/logLines";

const useLayoutStyles = makeStyles({
  error: { color: tokens.colorStatusDangerForeground1 },
  warning: { color: tokens.colorStatusWarningForeground1 },
  identifier: {
    overflow: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingBlock: tokens.spacingVerticalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  text: {
    paddingInline: tokens.spacingHorizontalL,
    paddingBottom: tokens.spacingVerticalXS,
    color: tokens.colorNeutralForeground2,
  },
  ol: {
    minWidth: "max-content",
  },
  li: {
    display: "flex",
    height: ui.glyph.large,
    alignItems: "center",
    whiteSpace: "pre",
  },
  molqFileTextText: {
    flexShrink: "0",
    WebkitUserSelect: "none",
    userSelect: "none",
    paddingInline: tokens.spacingHorizontalL,
    textAlign: "right",
    color: tokens.colorNeutralForeground2,
  },
  detail: {
    paddingRight: tokens.spacingHorizontalL,
  },
  molqFileTextText2: {
    color: tokens.colorNeutralForeground1,
  },
});

/** The most lines drawn at once; a scheduler file's end is what matters. */
export const MAX_LINES = ui.preview.logLines;

/** The file's lines, without the empty one after a final newline. */
export const textLines = (text: string): string[] => {
  const lines = text.split(/\r?\n/);
  return lines.at(-1) === "" ? lines.slice(0, -1) : lines;
};

export const MolqFileText = ({ text }: { text: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const { lines, kinds, offset } = useMemo(() => {
    const all = textLines(text);
    const allKinds = classifyLines(all);
    const from = Math.max(0, all.length - MAX_LINES);
    return { lines: all.slice(from), kinds: allKinds.slice(from), offset: from };
  }, [text]);
  const gutter = `calc(${String(offset + lines.length).length + 1}ch + ${ui.row.regular})`;
  return (
    <div className={layoutStyles.identifier}>
      {offset > 0 ? (
        <div className={layoutStyles.text}>
          Lines 1–{offset} are not shown; open the file to read them.
        </div>
      ) : null}
      <ol className={layoutStyles.ol}>
        {lines.map((line, index) => {
          const number = offset + index + 1;
          const kind = kinds[index] ?? null;
          return (
            <li
              key={number}
              aria-label={`Line ${number}${kind ? `, ${kind}` : ""}`}
              data-line={number}
              className={layoutStyles.li}
            >
              <span aria-hidden className={layoutStyles.molqFileTextText} style={{ width: gutter }}>
                {number}
              </span>
              <span
                className={mergeClasses(
                  layoutStyles.detail,
                  kind ? layoutStyles[kind] : layoutStyles.molqFileTextText2,
                )}
              >
                {line || " "}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
