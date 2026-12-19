/**
 * "Record a finished job…": a job that ran outside molab is recorded from the
 * command line (`molab runs adopt`), so the dialog gives the command for this
 * experiment to copy.
 */
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import type { JSX } from "react";
import { CommandBlock } from "@/app/renderers/experiment/CommandBlock";

const useStyles = makeStyles({
  content: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  text: { margin: "0" },
});

const quote = (text: string): string => (/^[\w.-]+$/.test(text) ? text : JSON.stringify(text));

export const adoptCommand = (projectName: string, experimentName: string): string =>
  [
    `molab runs adopt RUN -p ${quote(projectName)} -e ${quote(experimentName)} \\`,
    "  --product TASK=PATH --log FILE --job FILE --source FILE \\",
    "  --params '{...}'",
  ].join("\n");

export const RecordJobDialog = ({
  open,
  onOpenChange,
  projectName,
  experimentName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectName: string;
  experimentName: string;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Record a finished job</DialogTitle>
          <DialogContent className={styles.content}>
            <p className={styles.text}>
              Run this in the workspace with the job's products, log, scheduler script and source.
              The run appears here with its parameters.
            </p>
            <CommandBlock code={adoptCommand(projectName, experimentName)} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => onOpenChange(false)}>Close</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
};
