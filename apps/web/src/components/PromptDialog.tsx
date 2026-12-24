import { useDialogReturnFocus } from "./dialog/useDialogReturnFocus";
/** Promise-style prompt (L13): a quick input under the title bar. */

import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
} from "@fluentui/react-components";
import { type ReactNode, useCallback, useState } from "react";

export interface PromptOptions {
  title: ReactNode;
  description?: ReactNode;
  placeholder?: string;
  defaultValue?: string;
  label?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

interface InternalState extends PromptOptions {
  resolve: (value: string | null) => void;
}

interface UsePromptReturn {
  prompt: (options: PromptOptions) => Promise<string | null>;
  dialog: ReactNode;
}

export const usePrompt = (): UsePromptReturn => {
  const { captureFocus, onMotionFinish } = useDialogReturnFocus();
  const [state, setState] = useState<InternalState | null>(null);
  const [value, setValue] = useState("");

  const prompt = useCallback(
    (options: PromptOptions): Promise<string | null> =>
      new Promise<string | null>((resolve) => {
        // The value is in place before the input mounts, so it is selected on focus.
        setValue(options.defaultValue ?? "");
        captureFocus();
        setState({ ...options, resolve });
      }),
    [captureFocus],
  );

  const close = (result: string | null): void => {
    if (state) {
      state.resolve(result);
      setState(null);
    }
  };

  const submit = (): void => {
    const trimmed = value.trim();
    close(trimmed.length === 0 ? null : trimmed);
  };

  const dialog = (
    <Dialog
      surfaceMotion={{ onMotionFinish }}
      open={state !== null}
      onOpenChange={(_, data) => {
        if (!data.open) close(null);
      }}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            submit();
          }}
        >
          <DialogBody>
            <DialogTitle>{state?.title}</DialogTitle>
            <DialogContent>
              <Field
                label={state?.label ?? "Value"}
                hint={state?.description ? { children: state.description } : undefined}
              >
                <Input
                  appearance="underline"
                  value={value}
                  onFocus={(event) => event.target.select()}
                  placeholder={state?.placeholder}
                  onChange={(_, data) => setValue(data.value)}
                />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => close(null)}>{state?.cancelLabel ?? "Cancel"}</Button>
              <Button type="submit" appearance="primary">
                {state?.confirmLabel ?? "Confirm"}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
  return { prompt, dialog };
};
