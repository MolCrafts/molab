import { Checkbox, makeStyles, mergeClasses, shorthands, tokens } from "@fluentui/react-components";
import { ui } from "@/lib/ui-tokens";

/**
 * One markdown block of a knowledge page (L10), in the MkDocs reading style:
 * h2 22px regular with ¶ on hover, h3 16px semibold, body 15px, accent list
 * bullets, GFM task boxes that toggle their line, `molab:` links as chips,
 * document-relative images as captioned figures.
 *
 * Heading ids and task lines are matched by order within the block (the math
 * normaliser can shift line numbers, so positions are not used). It calls
 * react-markdown itself, with the shared math normaliser: the shared renderer
 * styles headings for panels, and its descendant rules would win here.
 */

import type { JSX, ReactNode } from "react";
import "katex/dist/katex.min.css";
import ReactMarkdown, { type Components, defaultUrlTransform } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { prepareMarkdownMath } from "@/lib/markdown-math";
import { isMolabRef } from "@/lib/molab-ref";
import { proxyKnowledgeImageUrl } from "../knowledgeMedia";
import { useOptionalDoc } from "./context";
import { RefChip } from "./RefChip";

const useLayoutStyles = makeStyles({
  linkToThisSection: {
    marginLeft: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
    textDecorationLine: "none",
    opacity: 0,
    transitionProperty: "background-color, color, opacity, transform",
    transitionTimingFunction: tokens.curveEasyEase,
    transitionDuration: tokens.durationNormal,
    "[data-hover-group]:hover &": {
      opacity: 1,
    },
    "&:focus-visible": {
      opacity: 1,
    },
  },
  h2: {
    marginTop: tokens.spacingVerticalXXL,
    marginBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightRegular,
  },
  docMarkdownH2: {
    marginTop: tokens.spacingVerticalXXXL,
    marginBottom: tokens.spacingVerticalM,
    scrollMarginTop: ui.row.compact,
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightRegular,
    "&:first-child": {
      marginTop: "0",
    },
  },
  h3: {
    marginTop: tokens.spacingVerticalXXL,
    marginBottom: tokens.spacingVerticalS,
    scrollMarginTop: ui.row.compact,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  h4: {
    marginTop: tokens.spacingVerticalL,
    marginBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  p: {
    marginBlock: tokens.spacingVerticalM,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  ul: {
    marginBlock: tokens.spacingVerticalM,
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  docMarkdownUl: {
    listStyleType: "none",
    paddingLeft: "0",
  },
  docMarkdownUl2: {
    listStyleType: "disc",
    "& ::marker": {
      color: tokens.colorBrandForegroundLink,
    },
    "&::marker": {
      color: tokens.colorBrandForegroundLink,
    },
    "& ::-webkit-details-marker": {
      color: tokens.colorBrandForegroundLink,
    },
    "&::-webkit-details-marker": {
      color: tokens.colorBrandForegroundLink,
    },
  },
  ol: {
    marginBlock: tokens.spacingVerticalM,
    listStyleType: "decimal",
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalXS,
    },
    paddingLeft: tokens.spacingHorizontalXXL,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    "& ::marker": {
      color: tokens.colorBrandForegroundLink,
    },
    "&::marker": {
      color: tokens.colorBrandForegroundLink,
    },
    "& ::-webkit-details-marker": {
      color: tokens.colorBrandForegroundLink,
    },
    "&::-webkit-details-marker": {
      color: tokens.colorBrandForegroundLink,
    },
  },
  li: {
    paddingLeft: tokens.spacingHorizontalXS,
  },
  blockquote: {
    marginBlock: tokens.spacingVerticalL,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    color: tokens.colorNeutralForeground2,
  },
  hr: {
    marginBlock: tokens.spacingVerticalXXL,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  code: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  docMarkdownCode: {
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    paddingInline: tokens.spacingHorizontalXS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  pre: {
    marginBlock: tokens.spacingVerticalL,
    overflowX: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalM,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  scrollArea: {
    marginBlock: tokens.spacingVerticalL,
    overflowX: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  th: {
    height: ui.row.small,
    borderBottomStyle: "solid",
    borderBottomWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalS,
    textAlign: "left",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground2,
  },
  td: {
    height: ui.row.small,
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  a: {
    color: tokens.colorBrandForegroundLink,
    textUnderlineOffset: ui.marker.rule,
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  figure: {
    marginBlock: tokens.spacingVerticalL,
    overflow: "hidden",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  img: {
    display: "block",
    maxWidth: "100%",
  },
  figcaption: {
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  content: {
    lineHeight: tokens.lineHeightBase300,
    overflowWrap: "anywhere",
  },
});

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const TASK = /^\s*[-*+]\s+\[[ xX]\]\s/;

/** Body-relative line numbers of the GFM task items in *text*, in order. */
export const taskLines = (text: string): number[] => {
  const out: number[] = [];
  let fence: string | null = null;
  text.split("\n").forEach((line, index) => {
    const marker = line.match(FENCE);
    if (fence !== null) {
      if (marker?.[1] && marker[1][0] === fence[0]) fence = null;
      return;
    }
    if (marker?.[1]) {
      fence = marker[1];
      return;
    }
    if (TASK.test(line)) out.push(index);
  });
  return out;
};

/** `<molab-markdown>` / `</molab-markdown>` lines wrap prose in an HTML document; they draw nothing. */
const stripWrapper = (text: string): string => text.replace(/^\s*<\/?molab-markdown\s*>\s*$/gm, "");

const Anchor = ({ id }: { id: string }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <a href={`#${id}`} aria-label="Link to this section" className={layoutStyles.linkToThisSection}>
      ¶
    </a>
  );
};

const TaskBox = ({
  checked,
  onToggle,
}: {
  checked: boolean;
  onToggle: (() => void) | null;
}): JSX.Element => {
  return (
    <Checkbox
      checked={checked}
      aria-label={checked ? "Mark not done" : "Mark done"}
      disabled={!onToggle}
      onChange={onToggle ?? undefined}
    />
  );
};

export interface DocMarkdownProps {
  text: string;
  /** Source line of the block's first line, to map task boxes back. */
  startLine: number;
  /** Anchor ids of this block's h2/h3, in order. */
  headingIds: readonly string[];
  /** Flip the task box on an absolute source line; absent = read-only. */
  onToggleTask?: (line: number) => void;
}

export const DocMarkdown = ({
  text,
  startLine,
  headingIds,
  onToggleTask,
}: DocMarkdownProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const doc = useOptionalDoc();
  const clean = stripWrapper(text);
  const tasks = taskLines(text);
  let heading = 0;
  let task = 0;
  const nextHeadingId = (): string | undefined => headingIds[heading++];

  const components: Components = {
    h1: ({ children }) => <h2 className={layoutStyles.h2}>{children}</h2>,
    h2: ({ children }) => {
      const id = nextHeadingId();
      return (
        <h2 id={id} data-hover-group="" className={layoutStyles.docMarkdownH2}>
          {children}
          {id ? <Anchor id={id} /> : null}
        </h2>
      );
    },
    h3: ({ children }) => {
      const id = nextHeadingId();
      return (
        <h3 id={id} data-hover-group="" className={layoutStyles.h3}>
          {children}
          {id ? <Anchor id={id} /> : null}
        </h3>
      );
    },
    h4: ({ children }) => <h4 className={layoutStyles.h4}>{children}</h4>,
    h5: ({ children }) => <h5 className={layoutStyles.h4}>{children}</h5>,
    h6: ({ children }) => <h6 className={layoutStyles.h4}>{children}</h6>,
    p: ({ children }) => <p className={layoutStyles.p}>{children}</p>,
    ul: ({ children, className }) => (
      <ul
        className={mergeClasses(
          layoutStyles.ul,
          className?.includes("contains-task-list")
            ? layoutStyles.docMarkdownUl
            : layoutStyles.docMarkdownUl2,
        )}
      >
        {children}
      </ul>
    ),
    ol: ({ children }) => <ol className={layoutStyles.ol}>{children}</ol>,
    li: ({ children }) => <li className={layoutStyles.li}>{children}</li>,
    input: ({ checked, type }) => {
      if (type !== "checkbox") return null;
      const line = tasks[task++];
      const toggle =
        onToggleTask && line !== undefined ? () => onToggleTask(startLine + line) : null;
      return <TaskBox checked={Boolean(checked)} onToggle={toggle} />;
    },
    blockquote: ({ children }) => (
      <blockquote className={layoutStyles.blockquote}>{children}</blockquote>
    ),
    hr: () => <hr className={layoutStyles.hr} />,
    code: ({ children, className }) =>
      className ? (
        <code className={mergeClasses(layoutStyles.code, className)}>{children}</code>
      ) : (
        <code className={layoutStyles.docMarkdownCode}>{children}</code>
      ),
    pre: ({ children }) => <pre className={layoutStyles.pre}>{children}</pre>,
    table: ({ children }) => (
      <div className={layoutStyles.scrollArea}>
        <table className={layoutStyles.table}>{children}</table>
      </div>
    ),
    th: ({ children }) => <th className={layoutStyles.th}>{children}</th>,
    td: ({ children }) => <td className={layoutStyles.td}>{children}</td>,
    a: ({ href, children }) =>
      isMolabRef(href) ? (
        <RefChip refText={href}>{children as ReactNode}</RefChip>
      ) : (
        <a
          href={href}
          target={href?.startsWith("/") || href?.startsWith("#") ? undefined : "_blank"}
          rel="noreferrer"
          className={layoutStyles.a}
        >
          {children}
        </a>
      ),
    img: ({ src, alt }) => {
      const url = typeof src === "string" && doc ? proxyKnowledgeImageUrl(doc.relPath, src) : src;
      return (
        <figure className={layoutStyles.figure}>
          <img
            src={typeof url === "string" ? url : undefined}
            alt={alt ?? ""}
            className={layoutStyles.img}
          />
          {alt ? <figcaption className={layoutStyles.figcaption}>{alt}</figcaption> : null}
        </figure>
      );
    },
  };

  // The page owns its type: the shared renderer styles headings for panels, not pages.
  return (
    <div className={layoutStyles.content}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: "ignore" }]]}
        urlTransform={(url) => (isMolabRef(url) ? url : defaultUrlTransform(url))}
        components={components}
      >
        {prepareMarkdownMath(clean)}
      </ReactMarkdown>
    </div>
  );
};
