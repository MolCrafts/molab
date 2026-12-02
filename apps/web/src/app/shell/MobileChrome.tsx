import { type JSX, useState } from "react";
import { FailureMessage } from "@/components/FailureMessage";

export function ConnectionBanner({ message }: { message: string }): JSX.Element | null {
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (dismissed === message) return null;
  return (
    <FailureMessage
      title="Could not reach the workspace"
      explanation={message}
      onDismiss={() => setDismissed(message)}
    />
  );
}
