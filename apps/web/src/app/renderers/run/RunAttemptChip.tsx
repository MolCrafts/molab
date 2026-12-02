/**
 * The run's attempt (L14): a chip at the right end of the run's views —
 * status glyph · eNN · latest / run result — whose menu (one line per
 * attempt) switches every view, core and plugin. The URL keeps it
 * (`?attempt=eNN`; the latest when absent).
 */
import {
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { CheckmarkRegular } from "@fluentui/react-icons";
import type { JSX } from "react";
import type { ExecutionRecordSummary } from "@/app/types";
import { StatusBadge } from "@/components/workbench/StatusBadge";
import { parseInstant } from "@/lib/format-time";
import { MODE_WORD, runResultExecution } from "./runStory";

const useLayoutStyles = makeStyles({
  menuPopover: {
    width: "320px",
  },
  runAttemptChipIdentifier: {
    minWidth: "32px",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  label: {
    minWidth: "0",
    flex: "1",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runAttemptChipIcon: {
    width: "0.875rem",
    height: "0.875rem",
  },
});

const clock = (iso: string | null): string => {
  const ms = parseInstant(iso);
  if (ms === null) return "";
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
};

/** “latest”, “run result”, both, or nothing. */
export const attemptWord = (
  history: readonly ExecutionRecordSummary[],
  executionId: string,
): string => {
  const latest = history.at(-1)?.executionId === executionId;
  const result = runResultExecution(history)?.execution.executionId === executionId;
  return [latest ? "latest" : "", result ? "run result" : ""].filter(Boolean).join(" · ");
};

export const RunAttemptChip = ({
  history,
  selected,
  onSelect,
}: {
  history: readonly ExecutionRecordSummary[];
  selected: string | null;
  onSelect: (executionId: string) => void;
}): JSX.Element | null => {
  const layoutStyles = useLayoutStyles();

  const current = history.find((item) => item.executionId === selected) ?? history.at(-1);
  if (!current) return null;
  const word = attemptWord(history, current.executionId);
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <MenuButton
          size="small"
          appearance="subtle"
          aria-label={`Attempt ${current.executionId}${word ? `, ${word}` : ""}. Switch attempt`}
        >
          Attempt {history.indexOf(current) + 1}
        </MenuButton>
      </MenuTrigger>
      <MenuPopover className={layoutStyles.menuPopover}>
        <MenuList>
          {[...history].reverse().map((attempt) => {
            const tag = attemptWord(history, attempt.executionId);
            const on = attempt.executionId === current.executionId;
            return (
              <MenuItem
                key={attempt.executionId}
                className={on ? undefined : undefined}
                onClick={() => onSelect(attempt.executionId)}
              >
                <StatusBadge status={attempt.status} />
                <span className={layoutStyles.runAttemptChipIdentifier}>{attempt.executionId}</span>
                <span className={layoutStyles.label}>
                  {[
                    MODE_WORD[attempt.mode] ?? attempt.mode,
                    clock(attempt.startedAt ?? attempt.createdAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {tag ? <span className={layoutStyles.caption}>{tag}</span> : null}
                {on ? (
                  <CheckmarkRegular aria-hidden className={layoutStyles.runAttemptChipIcon} />
                ) : null}
              </MenuItem>
            );
          })}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
};
