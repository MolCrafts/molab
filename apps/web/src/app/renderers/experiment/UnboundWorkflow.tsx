/**
 * Experiment · Workflow, none bound (States board): what binds one, as Python
 * to copy, and how the runs got here without one. No empty canvas.
 */
import { Button, Link, makeStyles, tokens } from "@fluentui/react-components";
import { CopyRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import { CommandBlock, copyText } from "@/app/renderers/experiment/CommandBlock";
import { useExperimentLayout } from "@/app/renderers/experiment/experimentLayout";
import { ui } from "@/lib/ui-tokens";

const WORKFLOW_GUIDE = "https://docs.molcrafts.org/molab/getting-started/first-workflow/";

const useStyles = makeStyles({
  body: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    maxWidth: ui.prose.wide,
  },
  text: { margin: "0", fontSize: tokens.fontSizeBase300, lineHeight: tokens.lineHeightBase300 },
  actions: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM },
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
  runCount,
}: {
  projectName: string;
  experimentName: string;
  runCount: number;
}): JSX.Element => {
  const layout = useExperimentLayout();
  const styles = useStyles();
  const snippet = bindSnippet(projectName, experimentName);
  return (
    <div className={layout.page}>
      <div className={styles.body}>
        <h2 className={layout.heading}>No workflow bound yet</h2>
        <p className={styles.text}>
          {runCount > 0
            ? `This experiment's ${runCount} ${runCount === 1 ? "run was" : "runs were"} recorded without a workflow (adopted jobs and monitors). Bind one to start new runs from here.`
            : "Bind a workflow to start runs from here."}{" "}
          Run this in Python after you build wf:
        </p>
        <CommandBlock code={snippet} copyButton={false} />
        <div className={styles.actions}>
          <Button icon={<CopyRegular />} onClick={() => void copyText(snippet)}>
            Copy
          </Button>
          <Link href={WORKFLOW_GUIDE} target="_blank" rel="noreferrer">
            Workflow guide
          </Link>
        </div>
      </div>
    </div>
  );
};
