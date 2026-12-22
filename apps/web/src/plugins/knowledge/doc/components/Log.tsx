import { Button, makeStyles, mergeClasses, Tooltip, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";

/**
 * `<molab-log run=… attempt=e01 file=run.log lines=1182-1185>` (L10): an
 * excerpt of one attempt's log, its lines numbered, error lines marked. ↗
 * opens the run's Logs view at the first line. Logs are read through the
 * attempt log API (`run.log` / `stdout.log` / `stderr.log`); any other
 * attempt-relative file through the attempt's file-text API — the browser
 * never composes a workspace path.
 */

import { DocumentTextRegular, OpenRegular, WindowConsoleRegular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import type { JSX } from "react";
import { runPath } from "@/app/entities/paths";
import { usePreview } from "@/app/preview/PreviewContext";
import { runLabel } from "@/app/runs/runTitle";
import { journalRefetchInterval, runFileTextQueryOptions } from "@/app/state/entityQueries";
import { executionLogQueryOptions } from "@/app/state/executionLog";
import type { RunSummary } from "@/app/types";
import type { DocComponentProps, DocComponentSpec } from "../context";
import { ComponentFrame, ComponentLoading, ComponentNotice } from "../frame";
import { runPreviewTarget, useDocRun } from "./docRuns";
import {
  type ExcerptLine,
  excerptLines,
  type LineRange,
  parseLineRange,
  streamOfFile,
} from "./logExcerpt";

const useLayoutStyles = makeStyles({
  ol: {
    overflowX: "auto",
    paddingBlock: tokens.spacingVerticalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  li: {
    display: "flex",
    minWidth: "max-content",
  },
  linesLi: {
    backgroundColor: tokens.colorStatusDangerBackground1,
    color: tokens.colorStatusDangerForeground1,
  },
  text: {
    width: ui.row.spacious,
    flex: "none",
    WebkitUserSelect: "none",
    userSelect: "none",
    paddingRight: tokens.spacingHorizontalM,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  detail: {
    whiteSpace: "pre",
    paddingRight: tokens.spacingHorizontalM,
  },
  icon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
    flex: "none",
  },
  identifier: {
    minWidth: "0",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  openInLogs: {
    marginLeft: "auto",
    flex: "none",
    borderRadius: tokens.borderRadiusMedium,
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: `${ui.marker.rule} solid var(--colorStrokeFocus2)`,
    },
  },
  footerIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  caption: {
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

const NAME = "molab-log";
const DEFAULT_FILE = "run.log";

interface LogSource {
  text: string | null;
  /** The head of the log was not read: line numbers are unknown. */
  truncated: boolean;
  loading: boolean;
  error: Error | null;
}

/** The attempt named, else the run's latest. */
const attemptOf = (run: RunSummary, written: string | undefined): string | null => {
  if (written) return written;
  const ids = (run.executionHistory ?? []).map((item) => item.executionId).sort();
  return ids.at(-1) ?? null;
};

const useLogSource = (run: RunSummary, executionId: string, file: string): LogSource => {
  const stream = streamOfFile(file);
  const status = run.executionHistory?.find((item) => item.executionId === executionId)?.status;
  const coords = {
    projectId: run.projectId,
    experimentId: run.experimentId,
    runId: run.id,
    executionId,
  };
  const log = useQuery({
    ...executionLogQueryOptions(coords, stream ?? "run", {
      live: journalRefetchInterval(status) !== false,
    }),
    enabled: stream !== null,
  });
  const other = useQuery({
    ...runFileTextQueryOptions(run.projectId, run.experimentId, run.id, executionId, file),
    enabled: stream === null,
  });
  if (stream) {
    return {
      text: log.data?.text ?? null,
      truncated: log.data?.truncated ?? false,
      loading: log.isPending,
      error: log.error,
    };
  }
  return {
    text: other.data ?? null,
    truncated: false,
    loading: other.isPending,
    error: other.error,
  };
};

const Lines = ({ lines }: { lines: readonly ExcerptLine[] }): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <ol className={layoutStyles.ol}>
      {lines.map((line) => (
        <li
          key={line.number}
          className={mergeClasses(layoutStyles.li, line.error && layoutStyles.linesLi)}
        >
          <span aria-hidden className={layoutStyles.text}>
            {line.number}
          </span>
          <span className={layoutStyles.detail}>{line.text}</span>
        </li>
      ))}
    </ol>
  );
};

const Footer = ({
  run,
  executionId,
  file,
  range,
}: {
  run: RunSummary;
  executionId: string;
  file: string;
  range: LineRange | null;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const preview = usePreview();
  const path = runPath(run.projectId, run.experimentId, run.id, "files", {
    attempt: executionId,
    line: range?.from ?? null,
  });
  return (
    <>
      <WindowConsoleRegular aria-hidden className={layoutStyles.icon} />
      <span className={layoutStyles.identifier}>
        {[runLabel(run), executionId, file].join(" · ")}
      </span>
      <Tooltip content="Open in Logs" relationship="label">
        <Button
          appearance="transparent"
          type="button"
          aria-label="Open in Logs"
          onClick={() => preview.open(runPreviewTarget(run), { path })}
          className={layoutStyles.openInLogs}
        >
          <OpenRegular aria-hidden className={layoutStyles.footerIcon} />
        </Button>
      </Tooltip>
    </>
  );
};

const Excerpt = ({
  run,
  executionId,
  file,
  range,
}: {
  run: RunSummary;
  executionId: string;
  file: string;
  range: LineRange | null;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const source = useLogSource(run, executionId, file);
  if (source.loading) return <ComponentLoading name={NAME} />;
  if (source.error || source.text === null) {
    return (
      <ErrorBar
        sentence="Could not display the log excerpt."
        detail={source.error?.message ?? `No log text is available for ${file} of ${executionId}.`}
      />
    );
  }
  if (source.truncated) {
    return (
      <ComponentNotice name={NAME}>
        {file} is longer than the browser keeps; its line numbers are only known in Logs.
      </ComponentNotice>
    );
  }
  const lines = excerptLines(source.text, range);
  return (
    <ComponentFrame
      label={`${file} of ${runLabel(run)} · ${executionId}`}
      footer={<Footer run={run} executionId={executionId} file={file} range={range} />}
    >
      {lines.length === 0 ? (
        <p className={layoutStyles.caption}>
          {range
            ? `Lines ${range.from}–${range.to} are past the end of ${file}.`
            : `${file} is empty.`}
        </p>
      ) : (
        <Lines lines={lines} />
      )}
    </ComponentFrame>
  );
};

export const Log = ({ attrs }: DocComponentProps): JSX.Element => {
  const run = useDocRun(attrs.run);
  const range = parseLineRange(attrs.lines);
  if (!attrs.run)
    return (
      <ErrorBar
        sentence="Could not display the log excerpt."
        explanation="Needs a run=molab:run/… attribute."
      />
    );
  if (!run)
    return (
      <ErrorBar
        sentence="Could not display the log excerpt."
        explanation={`${attrs.run} does not resolve.`}
      />
    );
  if (attrs.lines && !range) {
    return (
      <ErrorBar
        sentence="Could not display the log excerpt."
        explanation={`Cannot read lines=${attrs.lines} (write 1182-1185).`}
      />
    );
  }
  const executionId = attemptOf(run, attrs.attempt);
  if (!executionId)
    return <ComponentNotice name={NAME}>This run has no attempt yet.</ComponentNotice>;
  return (
    <Excerpt run={run} executionId={executionId} file={attrs.file || DEFAULT_FILE} range={range} />
  );
};

export const logSpec: DocComponentSpec = {
  name: NAME,
  label: "Log excerpt",
  description: "Numbered lines of an attempt's log, error lines marked; ↗ opens Logs there",
  keywords: ["log", "excerpt", "error", "traceback", "run.log", "stdout"],
  icon: DocumentTextRegular,
  template: { run: "molab:run/", attempt: "e01", file: "run.log", lines: "" },
  Component: Log,
};
