import { makeStyles, tokens } from "@fluentui/react-components";
import type { JSX } from "react";
import { MarkdownContent } from "@/components/ui/markdown";
import type { FilePreviewContentProps } from "@/lib/file-preview-plugins";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  article: {
    maxWidth: ui.measure.article,
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
  },
});

export const MarkdownPreview = ({ content }: FilePreviewContentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <article className={layoutStyles.article}>
      <MarkdownContent text={content} />
    </article>
  );
};
