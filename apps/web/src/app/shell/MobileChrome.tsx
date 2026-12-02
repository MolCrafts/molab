import { ErrorBar } from "@molcrafts/ui/react-error";
import { type JSX, useState } from "react";

export function ConnectionBanner({ message }: { message: string }): JSX.Element | null {
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (dismissed === message) return null;
  return (
    <ErrorBar
      sentence="Could not reach the workspace."
      explanation={message}
      dismiss={() => setDismissed(message)}
    />
  );
}
