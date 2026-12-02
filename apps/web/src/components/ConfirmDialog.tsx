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
  const [state, setState] = useState<InternalState | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        captureFocus();
        setState({ ...options, resolve });
      }),
    [captureFocus],
  );

  const close = (value: boolean): void => {
    if (state) {
      state.resolve(value);
      setState(null);
    }
  };

  const dialog = (
    <Dialog
      surfaceMotion={{ onMotionFinish }}
      open={state !== null}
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
