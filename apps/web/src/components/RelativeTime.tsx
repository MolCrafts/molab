/**
 * The one spelling of "when": relative ("4m ago"), with the absolute instant
 * in a tooltip. It re-reads the clock while it is on screen, so a live page's
 * "Last activity" keeps counting without a reload.
 */

import { Tooltip } from "@fluentui/react-components";
import { type JSX, useEffect, useState } from "react";
import { formatDateTime } from "@/lib/datetime";
import { formatRelative } from "@/lib/format-time";

const TICK_MS = 30_000;

const useClock = (): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
};

export interface RelativeTimeProps {
  /** An ISO instant; absent renders an em dash. */
  iso: string | null | undefined;
}

export const RelativeTime = ({ iso }: RelativeTimeProps): JSX.Element => {
  useClock();
  if (!iso || Number.isNaN(Date.parse(iso))) return <span>—</span>;
  return (
    <Tooltip content={formatDateTime(iso)} relationship="description">
      <time dateTime={iso}>{formatRelative(iso)}</time>
    </Tooltip>
  );
};
