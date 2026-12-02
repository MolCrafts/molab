import { makeStyles, shorthands, tokens } from "@fluentui/react-components";

import type { FilePreviewContentProps } from "@/lib/file-preview-plugins";

const useLayoutStyles = makeStyles({
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalS,
    },
    padding: tokens.spacingHorizontalM,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  workflowPreviewCaption: {
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: "color-mix(in oklab, var(--colorNeutralBackground3) 20%, transparent)",
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  pre: {
    maxHeight: "26.25rem",
    overflow: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    padding: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
});

export const WorkflowPreview = ({ content, name, path }: FilePreviewContentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  return (
    <div className={layoutStyles.content}>
      <div className={layoutStyles.caption}>Workflow preview</div>
      <div className={layoutStyles.workflowPreviewCaption}>
        <p>
          <strong>Name:</strong> {name}
        </p>
        <p>
          <strong>Path:</strong> {path}
        </p>
      </div>
      <pre className={layoutStyles.pre}>{content}</pre>
    </div>
  );
};
