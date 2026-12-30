import { useCallback, useRef } from "react";

/** Promise-driven dialogs can be opened by many commands, each with its own focus target. */
export function useDialogReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  const captureFocus = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, []);
  const onMotionFinish = (_event: null, { direction }: { direction: "enter" | "exit" }) => {
    if (direction === "enter") return;
    const target = opener.current;
    opener.current = null;
    requestAnimationFrame(() => {
      if (target?.isConnected) target.focus();
    });
  };
  return { captureFocus, onMotionFinish };
}
