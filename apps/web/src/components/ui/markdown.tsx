import { makeStyles, tokens } from "@fluentui/react-components";
import { type JSX, Suspense } from "react";
import { lazyWithPrefetch } from "@/lib/lazy-with-prefetch";

const useLayoutStyles = makeStyles({
  text: {
    whiteSpace: "pre-wrap",
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
    overflowWrap: "anywhere",
  },
});

const MarkdownContentImpl = lazyWithPrefetch(() =>
  import("./markdown-impl").then((module) => ({ default: module.MarkdownContent })),
);

export const prefetchMarkdown = (): void => {
  void MarkdownContentImpl.prefetch();
};

/**
 * Token-styled markdown. The KaTeX/remark stack is loaded on first use so the
 * shell is not blocked by math rendering. Until that chunk lands, the source
 * text is shown immediately.
 */
export const MarkdownContent = ({
  text,
  className,
}: {
  text: string;
  className?: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <Suspense fallback={<p className={layoutStyles.text}>{text}</p>}>
      <MarkdownContentImpl text={text} className={className} />
    </Suspense>
  );
};
