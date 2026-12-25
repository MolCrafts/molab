/**
 * Harvest a terminal run into Knowledge — Dialog form (replaces window.prompt).
 */
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Label,
  makeStyles,
  Select,
  Textarea,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { BookStarRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { isValidElement, type JSX, useState } from "react";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { toast } from "@/components/ui/toast";
import { mountPath } from "@/lib/mount";
import { ui } from "@/lib/ui-tokens";

const useLayoutStyles = makeStyles({
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
});

const KINDS = ["Finding", "Observation", "Report"] as const;

interface HarvestDialogProps {
  projectId: string;
  experimentId: string;
  runId: string;
  onHarvested: (path: string) => void;
  /** Omit with `open` given: the caller opens it (a menu item). */
  trigger?: JSX.Element | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function HarvestDialog({
  projectId,
  experimentId,
  runId,
  onHarvested,
  trigger,
  open: controlledOpen,
  onOpenChange,
}: HarvestDialogProps): JSX.Element {
  const layoutStyles = useLayoutStyles();

  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = (next: boolean): void => {
    setLocalOpen(next);
    onOpenChange?.(next);
  };
  const [kind, setKind] = useState<string>("Finding");
  const [narrative, setNarrative] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [narrativeError, setNarrativeError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    const text = narrative.trim();
    if (!text) {
      setNarrativeError("Narrative required.");
      return;
    }
    setNarrativeError(null);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${mountPath}/api/projects/${encodeURIComponent(projectId)}/experiments/${encodeURIComponent(experimentId)}/runs/${encodeURIComponent(runId)}/harvest`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cls: kind,
            narrative: text,
            created_by: "ui",
          }),
        },
      );
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(detail || res.statusText);
      }
      const body = (await res.json()) as { name?: string; path?: string };
      const path = body.path?.trim() || "";
      setOpen(false);
      setNarrative("");
      toast.success("Harvested");
      onHarvested(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setError(null);
      setNarrativeError(null);
    }
  };
  const opener =
    trigger === null
      ? undefined
      : (trigger ?? (
          <Tooltip content="Harvest to knowledge" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              aria-label="Harvest to knowledge"
              icon={<BookStarRegular className={layoutStyles.icon} />}
            />
          </Tooltip>
        ));
  const surface = (
    <DialogSurface key="surface">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!(!narrative.trim() || busy)) void submit();
        }}
        onKeyDown={(event) => handleDialogFormKey(event)}
      >
        <DialogBody>
          <DialogTitle>Harvest</DialogTitle>
          <DialogContent>
            <div className={layoutStyles.grid}>
              <Label htmlFor="harvest-kind">Kind</Label>
              <Select
                appearance="underline"
                value={kind}
                id="harvest-kind"
                onChange={(_, data) => setKind(data.value)}
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </Select>
            </div>
            <div className={layoutStyles.grid}>
              <Label htmlFor="harvest-narrative">Narrative</Label>
              <Textarea
                appearance="filled-lighter"
                id="harvest-narrative"
                value={narrative}
                onChange={(e) => setNarrative(e.target.value)}
                rows={4}
                placeholder="What does this run mean?"
                disabled={busy}
                aria-invalid={narrativeError ? true : undefined}
              />
              {narrativeError ? (
                <ErrorBar sentence="Could not generate the narrative." detail={narrativeError} />
              ) : null}
            </div>
            {error && <ErrorBar sentence="Could not harvest the run." detail={error} />}
          </DialogContent>
          <DialogActions>
            <Button type="button" disabled={busy} onClick={() => changeOpen(false)}>
              Cancel
            </Button>
            <Button appearance="primary" type="submit" disabled={!narrative.trim() || busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </DialogActions>
        </DialogBody>
      </form>
    </DialogSurface>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!busy) changeOpen(data.open);
      }}
    >
      {isValidElement(opener)
        ? [
            <DialogTrigger key="open" disableButtonEnhancement>
              {opener}
            </DialogTrigger>,
            surface,
          ]
        : surface}
    </Dialog>
  );
}
