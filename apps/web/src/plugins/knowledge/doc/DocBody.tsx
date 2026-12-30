import {
  Button,
  makeStyles,
  mergeClasses,
  shorthands,
  Textarea,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * A knowledge page's body (L10): its blocks in order, each editable in place.
 * Prose edits WYSIWYG (double-click, or the gutter pencil); an admonition,
 * tabs or a component edits as its source line(s). Edits go to the page draft;
 * a task box writes at once.
 */

import { EditRegular } from "@fluentui/react-icons";
import { type JSX, type KeyboardEvent, useMemo, useRef, useState } from "react";
import { type DocBlock, docHeadings, keepTrailing, parseDocBlocks, toggleTaskLine } from "./blocks";
import { AdmonitionView, ComponentBlockView, TabsView } from "./DocBlocks";
import { DocMarkdown } from "./DocMarkdown";
import { INSERT_TOKEN, InlineEditor } from "./InlineEditor";

const useLayoutStyles = makeStyles({
  blockSource: {
    marginBlock: tokens.spacingVerticalL,
    display: "block",
    width: "100%",
    resize: "none",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorBrandBackground),
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalM,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  text: {
    width: "100%",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("dashed"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalXXL,
    textAlign: "left",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    position: "relative",
    border: 0,
    padding: 0,
    margin: 0,
    minWidth: 0,
  },
  docBodyContent: {
    cursor: "text",
  },
  overlay: {
    position: "absolute",
    top: tokens.spacingVerticalXS,
    left: `calc(-1 * ${tokens.spacingHorizontalXXXL})`,
    display: "flex",
    width: ui.row.compact,
    height: ui.row.compact,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground2,
    opacity: 0,
    "fieldset:hover > &": {
      opacity: 1,
    },
    "&:hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    "&:focus-visible": {
      opacity: 1,
    },
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
});

interface EditRange {
  mode: "prose" | "source";
  start: number;
  end: number;
}

const lineCount = (text: string): number => text.split("\n").length;

const splice = (body: string, start: number, end: number, text: string): string => {
  const lines = body.split("\n");
  return [...lines.slice(0, start), ...text.split("\n"), ...lines.slice(end)].join("\n");
};

/** The edited prose with the "/" token line swapped for *block*, blank lines around it. */
export const placeInsert = (markdown: string, block: string): string =>
  markdown
    .replace(new RegExp(`^.*${INSERT_TOKEN}.*$`, "m"), `\n${block}\n`)
    .replace(/\n{3,}/g, "\n\n");

/** *text* without its line *line* (the page title, drawn above the body). */
const withoutLine = (text: string, line: number | null): string =>
  line === null
    ? text
    : text
        .split("\n")
        .map((value, index) => (index === line ? "" : value))
        .join("\n");

const SourceEditor = ({
  source,
  onDone,
}: {
  source: string;
  onDone: (next: string) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [value, setValue] = useState(source);
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      onDone(value);
    }
  };
  return (
    <Textarea
      appearance="filled-darker"
      autoFocus
      aria-label="Block source"
      value={value}
      rows={Math.max(2, lineCount(value))}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => onDone(value)}
      onKeyDown={onKeyDown}
      className={layoutStyles.blockSource}
    />
  );
};

const BlockView = ({
  block,
  titleLine,
  headingIds,
  onToggleTask,
}: {
  block: DocBlock;
  titleLine: number | null;
  headingIds: readonly string[];
  onToggleTask?: (line: number) => void;
}): JSX.Element | null => {
  switch (block.kind) {
    case "markdown": {
      const local = titleLine !== null && titleLine >= block.start && titleLine < block.end;
      const text = withoutLine(block.text, local ? titleLine - block.start : null);
      if (!text.trim()) return null;
      return (
        <DocMarkdown
          text={text}
          startLine={block.start}
          headingIds={headingIds}
          onToggleTask={onToggleTask}
        />
      );
    }
    case "admonition":
      return <AdmonitionView block={block} />;
    case "tabs":
      return <TabsView block={block} />;
    case "component":
      return <ComponentBlockView block={block} />;
  }
};

export interface DocBodyProps {
  relPath: string;
  body: string;
  /** Line of the leading `# Title`, drawn as the page title instead. */
  titleLine: number | null;
  writable: boolean;
  /** Apply an edit to the latest draft; `save` writes it at once. */
  update: (edit: (body: string) => string, options?: { save?: boolean }) => void;
}

const isBlankBlock = (block: DocBlock, titleLine: number | null): boolean => {
  if (block.kind !== "markdown") return false;
  const local = titleLine !== null && titleLine >= block.start && titleLine < block.end;
  return !withoutLine(block.text, local ? titleLine - block.start : null).trim();
};

export const DocBody = ({
  relPath,
  body,
  titleLine,
  writable,
  update,
}: DocBodyProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [edit, setEditState] = useState<EditRange | null>(null);
  // The range moves as the user types; the ref keeps it exact between renders.
  const editRef = useRef<EditRange | null>(null);
  const setEdit = (next: EditRange | null): void => {
    editRef.current = next;
    setEditState(next);
  };
  /** Replace the edited range with *text* and move the range's end to match. */
  const replaceEdited = (text: string, options?: { save?: boolean; finish?: boolean }): void => {
    const range = editRef.current;
    if (!range) return;
    const { start, end } = range;
    setEdit(options?.finish ? null : { ...range, end: start + lineCount(text) });
    update((current) => splice(current, start, end, text), options);
  };
  const blocks = useMemo(() => parseDocBlocks(body), [body]);
  const headings = useMemo(() => docHeadings(blocks), [blocks]);
  const idsFor = (block: DocBlock): string[] =>
    headings.filter((h) => h.line >= block.start && h.line < block.end).map((h) => h.id);
  const lines = body.split("\n");

  const begin = (block: DocBlock): void => {
    if (!writable) return;
    setEdit({
      mode: block.kind === "markdown" ? "prose" : "source",
      start: block.start,
      end: block.end,
    });
  };
  const toggleTask = writable
    ? (line: number): void => update((current) => toggleTaskLine(current, line), { save: true })
    : undefined;

  if (!body.trim() && !edit) {
    return (
      <Button
        appearance="transparent"
        type="button"
        disabled={!writable}
        onClick={() => setEdit({ mode: "prose", start: 0, end: lines.length })}
        className={layoutStyles.text}
      >
        Empty. Click to write; “/” inserts a block.
      </Button>
    );
  }

  return (
    <div>
      {blocks.map((block) => {
        if (edit && block.start > edit.start && block.start < edit.end) return null;
        if (edit && block.start === edit.start) {
          const source = lines.slice(edit.start, edit.end).join("\n");
          if (edit.mode === "source") {
            return (
              <SourceEditor
                key={`edit-${edit.start}`}
                source={source}
                onDone={(next) => {
                  if (next !== source) replaceEdited(next, { finish: true });
                  else setEdit(null);
                }}
              />
            );
          }
          return (
            <InlineEditor
              key={`edit-${edit.start}`}
              relPath={relPath}
              markdown={source}
              onChange={(next) => replaceEdited(keepTrailing(source, next))}
              onDone={() => setEdit(null)}
              onInsert={(next, inserted) =>
                replaceEdited(placeInsert(next, inserted), { finish: true })
              }
            />
          );
        }
        if (isBlankBlock(block, titleLine)) return null;
        const view = (
          <BlockView
            block={block}
            titleLine={titleLine}
            headingIds={idsFor(block)}
            onToggleTask={toggleTask}
          />
        );
        return (
          // Double-click is the mouse shortcut; the gutter pencil is the keyboard way in.
          <fieldset
            key={`${block.kind}-${block.start}`}
            className={mergeClasses(
              layoutStyles.content,
              writable && block.kind === "markdown" && layoutStyles.docBodyContent,
            )}
            aria-label={block.kind === "markdown" ? "Document paragraph" : "Document block"}
            onDoubleClick={writable && block.kind === "markdown" ? () => begin(block) : undefined}
          >
            {writable ? (
              <Tooltip
                content={block.kind === "markdown" ? "Edit" : "Edit source"}
                relationship="label"
              >
                <Button
                  appearance="transparent"
                  type="button"
                  aria-label={block.kind === "markdown" ? "Edit" : "Edit source"}
                  onClick={() => begin(block)}
                  className={layoutStyles.overlay}
                >
                  <EditRegular aria-hidden className={layoutStyles.icon} />
                </Button>
              </Tooltip>
            ) : null}
            {view}
          </fieldset>
        );
      })}
    </div>
  );
};
