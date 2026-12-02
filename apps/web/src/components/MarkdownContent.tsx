import { makeStyles, mergeClasses, tokens, typographyStyles } from "@fluentui/react-components";
import type { JSX } from "react";
import ReactMarkdown, { type Components, defaultUrlTransform } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import { prepareMarkdownMath } from "@/lib/markdown-math";

const useStyles = makeStyles({
  prose: {
    "& :where(h1)": typographyStyles.title1,
    "& :where(h2)": typographyStyles.title2,
    "& :where(h3)": typographyStyles.subtitle1,
    "& :where(h4)": typographyStyles.subtitle2,
    "& :where(h5, h6)": typographyStyles.body1Strong,
    "& :where(h1, h2, h3, h4, h5, h6):not(:first-child)": {
      marginBlockStart: tokens.spacingVerticalL,
    },
    "& :where(p, ul, ol):not(:first-child)": { marginBlockStart: tokens.spacingVerticalS },
    "& ul": { listStyleType: "disc" },
    "& ol": { listStyleType: "decimal" },
    "& :where(ul, ol)": { paddingInlineStart: tokens.spacingHorizontalXXL },
    "& .task-list-item": { listStyleType: "none" },
  },
});

type UrlTransform = (url: string) => string | undefined;

export function MarkdownContent({
  text,
  className,
  urlTransform,
  components,
}: {
  text: string;
  className?: string;
  urlTransform?: UrlTransform;
  components?: Components;
}): JSX.Element {
  return (
    <div className={mergeClasses(useStyles().prose, className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: "ignore" }]]}
        urlTransform={(url) => {
          const next = urlTransform?.(url);
          return next === undefined ? defaultUrlTransform(url) : next;
        }}
        components={components}
      >
        {prepareMarkdownMath(text)}
      </ReactMarkdown>
    </div>
  );
}
