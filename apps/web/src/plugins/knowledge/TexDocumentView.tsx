import { makeStyles, tokens } from "@fluentui/react-components";
import { type JSX, useMemo } from "react";
import { LazySurface } from "@/app/layout/LazySurface";
import { useContributionGeneration } from "@/lib/contribution-runtime";
import { filePreviewPluginRegistry } from "@/lib/file-preview-plugins";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  pre: {
    height: "100%",
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalL,
    paddingBlock: tokens.spacingVerticalXXL,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
    [ui.media.medium]: {
      paddingInline: tokens.spacingHorizontalXXXL,
    },
  },
  lazySurface: {
    height: "100%",
  },
});

/**
 * Open a TeX file with whichever preview plugin claimed `.tex`.
 * The knowledge plugin does not import that engine. With no preview
 * registered, the source is the view.
 */
export const TexDocumentView = ({
  content,
  name,
  path,
}: {
  content: string;
  name: string;
  path: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const generation = useContributionGeneration();
  const plugin = useMemo(() => {
    void generation;
    return filePreviewPluginRegistry.getPluginForFile(name, path);
  }, [generation, name, path]);

  if (!plugin) {
    return <pre className={layoutStyles.pre}>{content}</pre>;
  }

  const Preview = plugin.Component;
  return (
    <LazySurface
      resetKey={`knowledge-tex:${plugin.id}:${path}`}
      loadingTitle={`Loading ${plugin.name}…`}
      className={layoutStyles.lazySurface}
    >
      <Preview content={content} name={name} path={path} folderId="knowledge" />
    </LazySurface>
  );
};
