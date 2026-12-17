/**
 * An experiment with no workflow (Figma L06-6, decision 6): what binds one, as
 * Python to copy. No empty canvas, and no “open a workflow file” with nothing
 * to click.
 */
import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { CopyRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { EmptyState } from "@/app/components/entity/EmptyState";
import { toast } from "@/components/ui/toast";

const useLayoutStyles = makeStyles({
  scrollArea: {
    height: "100%",
    minHeight: "0",
    overflow: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  content: {
    "& > :not(:last-child)": {
      marginBlockEnd: tokens.spacingVerticalL,
    },
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalXXL,
  },
});

const py = (text: string): string => JSON.stringify(text);

export const bindSnippet = (projectName: string, experimentName: string): string =>
  [
    "import molab",
    "",
    `exp = molab.Workspace(".").get_folder(${py(projectName)}).get_folder(${py(experimentName)})`,
    "exp.define(wf)  # binds wf to this experiment",
  ].join("\n");

export const UnboundWorkflow = ({
  projectName,
  experimentName,
}: {
  projectName: string;
  experimentName: string;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const snippet = bindSnippet(projectName, experimentName);
  return (
    <div className={layoutStyles.scrollArea}>
      <div className={layoutStyles.content}>
        <EmptyState
          title="No workflow bound yet"
          action={
            <Button
              icon={<CopyRegular />}
              onClick={async () => {
                await navigator.clipboard.writeText(snippet);
                toast("Copied");
              }}
            >
              Copy Python command
            </Button>
          }
        />
      </div>
    </div>
  );
};
