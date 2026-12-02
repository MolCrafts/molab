import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from "@fluentui/react-components";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { FailureMessage } from "@/components/FailureMessage";
/**
 * Seed one pending run per cell of a parameter grid.
 *
 * The editor is {@link SweepAxesEditor}. This dialog compiles the draft and
 * calls the seed endpoint, which skips cells that already exist.
 */

import { type JSX, useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "@/api/errors";
import { sweepApi } from "@/api/sweep";
import { missingCellCount } from "@/app/renderers/experiment/experimentStory";

import { toast } from "@/components/ui/toast";
import { type AxisDraft, compileSweep, draftsFromParameterSpace } from "./grid";
import { SweepAxesEditor } from "./SweepAxesEditor";

export interface SweepDialogProps {
  projectId: string;
  experimentId: string;
  parameterSpace?: Record<string, unknown>;
  /** Runs the experiment already has: their combinations are not created again. */
  runs?: readonly { parameters?: Record<string, unknown> }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: number) => void;
}

export const SweepDialog = ({
  projectId,
  experimentId,
  parameterSpace,
  runs = [],
  open,
  onOpenChange,
  onCreated,
}: SweepDialogProps): JSX.Element => {
  const [drafts, setDrafts] = useState<AxisDraft[]>(() => draftsFromParameterSpace(parameterSpace));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpen = useRef(false);
  const compiled = compileSweep(drafts);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setDrafts(draftsFromParameterSpace(parameterSpace));
      setError(null);
    }
    wasOpen.current = open;
  }, [open, parameterSpace]);

  const submit = async (): Promise<void> => {
    if ("error" in compiled) {
      setError(compiled.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const seeded = await sweepApi.seed(projectId, experimentId, compiled.grid.axes);
      const created = seeded.created.length;
      toast.success(
        created === 0
          ? `All ${seeded.cells} combinations already exist`
          : `${created} runs created`,
      );
      onOpenChange(false);
      onCreated(created);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not seed the sweep."));
    } finally {
      setBusy(false);
    }
  };

  const cells = "grid" in compiled ? compiled.grid.cells : null;
  // The server keeps existing cells; say how many are new before anything is sent.
  const fresh = "grid" in compiled ? missingCellCount(compiled.grid.axes, runs) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!busy) onOpenChange(data.open);
      }}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!(cells === null || fresh === 0 || busy)) void submit();
          }}
          onKeyDown={(event) => handleDialogFormKey(event, false)}
        >
          <DialogBody>
            <DialogTitle>Sweep</DialogTitle>
            <DialogContent>
              <p>
                {cells === null || fresh === null
                  ? "One run per combination of the values below."
                  : `${cells} ${cells === 1 ? "combination" : "combinations"} · ${cells - fresh} already run · ${fresh} new`}
              </p>
              <SweepAxesEditor drafts={drafts} disabled={busy} onChange={setDrafts} />
              {error && <FailureMessage title="Could not create the sweep">{error}</FailureMessage>}
            </DialogContent>
            <DialogActions>
              <Button type="button" disabled={busy} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                type="submit"
                disabled={cells === null || fresh === 0 || busy}
              >
                {busy
                  ? "Creating…"
                  : fresh === null
                    ? "Create runs"
                    : `Create ${fresh} ${fresh === 1 ? "run" : "runs"}`}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
};
