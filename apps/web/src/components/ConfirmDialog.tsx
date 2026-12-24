import { useDialogReturnFocus } from "./dialog/useDialogReturnFocus";
/**
 * Promise-style confirm and alert (L13): one dialog shape for every "are you
 * sure" — Cancel · Primary text buttons, a destructive primary in danger, focus
 * starting on Cancel. Replaces the icon-only ✓ ✕ and the native `confirm`.
 */

import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from "@fluentui/react-components";
import { type ReactNode, useCallback, useState } from "react";

import { isSubmitShortcut } from "./dialog/dialogKeys";

export interface ConfirmOptions {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface InternalState extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export interface UseConfirmReturn {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  dialog: ReactNode;
}

export const useConfirm = (): UseConfirmReturn => {
  const { captureFocus, onMotionFinish } = useDialogReturnFocus();
  // The question outlives its answer: the closing dialog still shows it.
  const [state, setState] = useState<InternalState | null>(null);
  const [open, setOpen] = useState(false);

  const confirm = useCallback(
    (options: ConfirmOptions): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        captureFocus();
        setState({ ...options, resolve });
        setOpen(true);
      }),
    [captureFocus],
  );

  const close = (value: boolean): void => {
    state?.resolve(value);
    setOpen(false);
  };

  const dialog = (
    <Dialog
      surfaceMotion={{ onMotionFinish }}
      open={open}
      modalType={state?.destructive ? "alert" : "modal"}
      onOpenChange={(_, data) => {
        if (!data.open) close(false);
      }}
    >
      <DialogSurface
        onKeyDown={(event) => {
          if (isSubmitShortcut(event.nativeEvent)) {
            event.preventDefault();
            close(true);
          }
        }}
      >
        <DialogBody>
          <DialogTitle>{state?.title}</DialogTitle>
          <DialogContent>{state?.description}</DialogContent>
          <DialogActions>
            <Button onClick={() => close(false)}>{state?.cancelLabel ?? "Cancel"}</Button>
            <Button appearance="primary" onClick={() => close(true)}>
              {state?.confirmLabel ?? "Confirm"}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );

  return { confirm, dialog };
};
