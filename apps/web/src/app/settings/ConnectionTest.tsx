import { Badge } from "@fluentui/react-components";
import type { JSX } from "react";
import type { TargetTestResponse } from "@/api/generated/models/TargetTestResponse";
import { FailureMessage } from "@/components/FailureMessage";

export interface TestOutcome {
  result: TargetTestResponse;
  at: number;
}

const ago = (at: number): string => {
  const seconds = Math.round((Date.now() - at) / 1000);
  if (seconds < 60) return "tested now";
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `tested ${minutes} min ago` : `tested ${Math.round(minutes / 60)} h ago`;
};

export function TestStatus({ outcome }: { outcome: TestOutcome | null }): JSX.Element {
  if (!outcome) return <Badge appearance="outline">Not tested</Badge>;
  return (
    <Badge color={outcome.result.ok ? "success" : "danger"}>
      {outcome.result.ok ? "Reachable" : "Unreachable"}, {ago(outcome.at)}
    </Badge>
  );
}
export function TestChecks({ outcome }: { outcome: TestOutcome | null }): JSX.Element | null {
  if (!outcome) return null;
  return (
    <div role="status">
      <ul aria-label="Test checks">
        {outcome.result.checks.map((check) => (
          <li key={check.label}>
            <Badge color={check.ok ? "success" : "danger"}>{check.ok ? "Passed" : "Failed"}</Badge>{" "}
            {check.label}
            {check.detail && ` — ${check.detail}`}
          </li>
        ))}
      </ul>
      {outcome.result.error && (
        <FailureMessage title="The connection test failed">{outcome.result.error}</FailureMessage>
      )}
    </div>
  );
}
