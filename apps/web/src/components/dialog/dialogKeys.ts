/** ⌘↵ / Ctrl-↵ submits any dialog (L13); a plain ↵ is the field's own. */
export const isSubmitShortcut = (
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "isComposing">,
): boolean => event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.isComposing;

/** Multi-field editors reserve plain Enter for the current field. */
export function handleDialogFormKey(
  event: import("react").KeyboardEvent<HTMLFormElement>,
  submitOnEnter = true,
) {
  if (event.target instanceof Element && event.target.closest('[role="listbox"]')) return;
  if (isSubmitShortcut(event.nativeEvent)) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.requestSubmit();
  } else if (!submitOnEnter && event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
  }
}
