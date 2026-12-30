import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import type { FilePreviewContentProps } from "@/lib/file-preview-plugins";
import { ui } from "@/lib/ui-tokens";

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
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground2,
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  pre: {
    maxHeight: ui.measure.panel,
    overflow: "auto",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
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
