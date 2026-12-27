import { toast } from "@/components/ui/toast";

/** Put `text` on the clipboard and say so; `what` names it ("Copied reference"). */
export const copyText = (text: string, what: string): void => {
  void navigator.clipboard.writeText(text).then(
    () => toast(`Copied ${what}`),
    () => toast.error(`Could not copy ${what}.`, "The browser refused the clipboard."),
  );
};
