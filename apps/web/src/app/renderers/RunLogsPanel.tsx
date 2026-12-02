/**
 * Logs view (Figma L04-8): one attempt's `stdout`, `stderr` or `run.log`, one
 * stream at a time, with line numbers, find, ↑↓ between error and warning
 * lines, and download. Opened at a line (the evidence's "Open in Logs at line
 * N") it scrolls there and marks it. The attempt is the page's; this view
 * never chooses one. Lines render in a window, so a 2 MB log stays fast.
 */
import {
  Button,
  Field,
  Input,
  makeStyles,
  mergeClasses,
  shorthands,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  ArrowDownloadRegular,
  ChevronDownRegular,
  ChevronUpRegular,
  SearchRegular,
} from "@fluentui/react-icons";
import {
  type JSX,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiErrorMessage } from "@/api/errors";
import { EmptyState } from "@/app/components/entity/EmptyState";
import {
  classifyLines,
  findLines,
  type LineKind,
  lineStops,
  stepTo,
} from "@/app/renderers/logLines";
import {
  type ExecutionLogCoords,
  LOG_STREAMS,
  type LogStream,
  logFileOf,
  useExecutionLog,
} from "@/app/state/executionLog";
import { FailureMessage } from "@/components/FailureMessage";

const useLayoutStyles = makeStyles({
  error: { color: tokens.colorStatusDangerForeground1 },
  warning: { color: tokens.colorStatusWarningForeground1 },
  logStream: {
    display: "flex",
    height: "24px",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
    padding: tokens.spacingHorizontalXXS,
  },
  identifier: {
    height: "100%",
    borderRadius: tokens.borderRadiusMedium,
    paddingInline: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  button: {
    "&:hover": {
      color: tokens.colorNeutralForeground1,
    },
    "&:focus-visible": {
      outlineStyle: "solid",
      outline: "2px solid var(--colorStrokeFocus2)",
    },
  },
  text: {
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
  },
  mark: {
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
    color: "inherit",
  },
  logLinesIdentifier: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  content: {
    position: "relative",
    minWidth: "max-content",
  },
  overlay: {
    position: "absolute",
    insetInline: "0",
    display: "flex",
    whiteSpace: "pre",
    paddingRight: tokens.spacingHorizontalL,
  },
  logLinesContent: {
    backgroundColor: tokens.colorStatusDangerBackground1,
  },
  logLinesContent2: {
    backgroundColor: tokens.colorNeutralBackground1Hover,
  },
  logLinesText: {
    position: "sticky",
    left: "0",
    flexShrink: "0",
    WebkitUserSelect: "none",
    userSelect: "none",
    backgroundColor: "inherit",
    paddingRight: tokens.spacingHorizontalL,
    paddingLeft: tokens.spacingHorizontalL,
    textAlign: "right",
    color: tokens.colorNeutralForeground2,
  },
  logLinesText2: {
    color: tokens.colorNeutralForeground1,
  },
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flex: "1",
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
  },
  row: {
    display: "flex",
    height: "32px",
    flexShrink: "0",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalXXL,
  },
  label: {
    display: "flex",
    height: "24px",
    width: "224px",
    alignItems: "center",
    gap: "4px",
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("1px"),
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalS,
    "&:focus-within": {
      ...shorthands.borderColor(tokens.colorBrandBackground),
    },
  },
  icon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: "0",
    color: tokens.colorNeutralForeground2,
  },
  findInLog: {
    minWidth: "0",
    flex: "1",
    backgroundColor: "transparent",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
    "&::placeholder": {
      color: tokens.colorNeutralForeground2,
    },
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground2,
  },
  runLogsPanelCaption: {
    marginLeft: "auto",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runLogsPanelIcon: {
    width: "1rem",
    height: "1rem",
  },
  runLogsPanelCaption2: {
    flexShrink: "0",
    borderBottomStyle: "solid",
    borderBottomWidth: "1px",
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: "4px",
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  runLogsPanelText: {
    color: tokens.colorBrandForeground1,
    "&:hover": {
      textDecorationLine: "underline",
    },
  },
  runLogsPanelText2: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  runLogsPanelText3: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorStatusDangerForeground1,
  },
  runLogsPanelText4: {
    paddingInline: tokens.spacingHorizontalXXL,
    paddingBlock: tokens.spacingVerticalL,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontStyle: "italic",
    color: tokens.colorNeutralForeground2,
  },
});

const ROW = 20;
const OVERSCAN = 30;

const STREAM_LABEL: Record<LogStream, string> = {
  stdout: "stdout",
  stderr: "stderr",
  run: "run.log",
};

interface RunLogsPanelProps {
  onStart: () => void;
  /** The attempt to follow; null when the run has none. */
  execution: ExecutionLogCoords | null;
  /** The attempt is active: follow its logs as they grow. */
  live?: boolean;
  /** The stream shown first. */
  defaultStream?: LogStream;
  /** 1-based line to open at, in the stream shown first. */
  line?: number | null;
  /** Open one of the attempt's files (attempt-relative path) in the file view. */
  onOpenFile?: (path: string) => void;
}

const StreamSwitch = ({
  stream,
  onChange,
}: {
  stream: LogStream;
  onChange: (next: LogStream) => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <fieldset aria-label="Log stream" className={layoutStyles.logStream}>
      {LOG_STREAMS.map((item) => (
        <Button
          appearance="transparent"
          key={item}
          type="button"
          aria-pressed={item === stream}
          onClick={() => onChange(item)}
          className={mergeClasses(
            layoutStyles.identifier,
            layoutStyles.button,
            item === stream && layoutStyles.text,
          )}
        >
          {STREAM_LABEL[item]}
        </Button>
      ))}
    </fieldset>
  );
};

/** Lines in a fixed-height window: only what is on screen (plus a margin) is in the DOM. */
const LogLines = ({
  lines,
  kinds,
  marked,
  matches,
  query,
  scrollRef,
  onScroll,
}: {
  lines: readonly string[];
  kinds: readonly LineKind[];
  /** 0-based line drawn as the current one. */
  marked: number | null;
  matches: ReadonlySet<number>;
  query: string;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [view, setView] = useState({ top: 0, height: 600 });
  const measure = useCallback(() => {
    const element = scrollRef.current;
    if (element) setView({ top: element.scrollTop, height: element.clientHeight || 600 });
  }, [scrollRef]);
  useLayoutEffect(() => {
    measure();
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure, scrollRef]);
  const first = Math.max(0, Math.floor(view.top / ROW) - OVERSCAN);
  const last = Math.min(lines.length, Math.ceil((view.top + view.height) / ROW) + OVERSCAN);
  const gutter = `${String(lines.length).length + 1}ch`;
  const needle = query.trim().toLowerCase();
  const paint = (text: string): JSX.Element | string => {
    if (!needle) return text || " ";
    const at = text.toLowerCase().indexOf(needle);
    if (at < 0) return text || " ";
    return (
      <>
        {text.slice(0, at)}
        <mark className={layoutStyles.mark}>{text.slice(at, at + needle.length)}</mark>
        {text.slice(at + needle.length)}
      </>
    );
  };
  return (
    <div
      ref={scrollRef}
      onScroll={() => {
        measure();
        onScroll();
      }}
      className={layoutStyles.logLinesIdentifier}
    >
      <ol
        aria-label="Log lines"
        style={{ height: lines.length * ROW }}
        className={layoutStyles.content}
      >
        {lines.slice(first, last).map((text, offset) => {
          const index = first + offset;
          const kind = kinds[index] ?? null;
          return (
            <li
              key={index}
              aria-label={`Line ${index + 1}${kind ? `, ${kind}` : ""}`}
              aria-current={index === marked ? "location" : undefined}
              data-line={index + 1}
              className={mergeClasses(
                layoutStyles.overlay,
                index === marked && layoutStyles.logLinesContent,
                index !== marked && matches.has(index) && layoutStyles.logLinesContent2,
              )}
              style={{ top: index * ROW, height: ROW, lineHeight: `${ROW}px` }}
            >
              <span
                aria-hidden
                className={layoutStyles.logLinesText}
                style={{ width: `calc(${gutter} + 2rem)` }}
              >
                {index + 1}
              </span>
              <span className={kind ? layoutStyles[kind] : layoutStyles.logLinesText2}>
                {paint(text)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export const RunLogsPanel = ({
  onStart,
  execution,
  live = false,
  defaultStream = "run",
  line = null,
  onOpenFile,
}: RunLogsPanelProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [stream, setStream] = useState<LogStream>(defaultStream);
  const [query, setQuery] = useState("");
  const [marked, setMarked] = useState<number | null>(line ? line - 1 : null);
  const log = useExecutionLog(
    execution?.projectId ?? "",
    execution?.experimentId ?? "",
    execution?.runId ?? "",
    execution?.executionId ?? "",
    stream,
    { live, enabled: Boolean(execution) },
  );
  const text = log.data?.text ?? null;
  const lines = useMemo(() => (text ? text.replace(/\n$/, "").split("\n") : []), [text]);
  const kinds = useMemo(() => classifyLines(lines), [lines]);
  const { errors, warnings, stops } = useMemo(() => lineStops(kinds), [kinds]);
  const found = useMemo(() => findLines(lines, query), [lines, query]);
  const matchSet = useMemo(() => new Set(found), [found]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(line === null);
  const scrollTo = useCallback((index: number) => {
    const element = scrollRef.current;
    if (!element) return;
    pinned.current = false;
    element.scrollTop = Math.max(0, index * ROW - element.clientHeight / 3);
  }, []);

  // A new target line (from the evidence) re-opens run.log at it.
  useEffect(() => {
    if (line === null) return;
    setStream(defaultStream);
    setMarked(line - 1);
  }, [line, defaultStream]);
  // Once the lines are in, go to the marked one; while live and at the bottom, follow.

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (marked !== null && lines.length > marked && !pinned.current) {
      scrollTo(marked);
      return;
    }
    if (live && pinned.current) element.scrollTop = element.scrollHeight;
  }, [lines.length, live, marked, scrollTo]);
  useEffect(() => {
    if (marked !== null) scrollTo(marked);
  }, [marked, scrollTo]);

  const onScroll = (): void => {
    const element = scrollRef.current;
    if (element)
      pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < ROW;
  };
  const go = (targets: readonly number[], direction: 1 | -1): void => {
    const next = stepTo(targets, marked, direction);
    if (next !== null) setMarked(next);
  };
  const onFindKey = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      go(found, event.shiftKey ? -1 : 1);
    } else if (event.key === "Escape" && query) {
      event.stopPropagation();
      setQuery("");
    }
  };
  const download = (): void => {
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${execution?.executionId ?? "attempt"}-${logFileOf(stream)}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const stopsText = [
    errors > 0 ? `${errors} ${errors === 1 ? "error" : "errors"}` : null,
    warnings > 0 ? `${warnings} ${warnings === 1 ? "warning" : "warnings"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const findText = query.trim()
    ? found.length === 0
      ? "No results"
      : `${marked !== null && matchSet.has(marked) ? found.indexOf(marked) + 1 : "?"} of ${found.length}`
    : null;

  if (!execution)
    return (
      <EmptyState
        title="No attempts yet"
        action={
          <Button appearance="primary" onClick={onStart}>
            Start run
          </Button>
        }
      />
    );
  return (
    <div className={layoutStyles.column}>
      <div className={layoutStyles.row}>
        <StreamSwitch
          stream={stream}
          onChange={(next) => {
            setStream(next);
            setMarked(null);
            pinned.current = true;
          }}
        />
        <Field className={layoutStyles.label}>
          <Input
            appearance="underline"
            type="search"
            contentBefore={<SearchRegular aria-hidden className={layoutStyles.icon} />}
            aria-label="Find in log"
            placeholder="Find in log"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onFindKey}
            className={layoutStyles.findInLog}
          />
        </Field>
        {findText ? <span className={layoutStyles.caption}>{findText}</span> : null}
        <span className={layoutStyles.runLogsPanelCaption}>{stopsText}</span>
        <Tooltip content="Previous error or warning" relationship="label">
          <Button
            disabled={stops.length === 0}
            onClick={() => go(stops, -1)}
            appearance="subtle"
            size="small"
            aria-label="Previous error or warning"
            icon={<ChevronUpRegular aria-hidden className={layoutStyles.runLogsPanelIcon} />}
          />
        </Tooltip>
        <Tooltip content="Next error or warning" relationship="label">
          <Button
            disabled={stops.length === 0}
            onClick={() => go(stops, 1)}
            appearance="subtle"
            size="small"
            aria-label="Next error or warning"
            icon={<ChevronDownRegular aria-hidden className={layoutStyles.runLogsPanelIcon} />}
          />
        </Tooltip>
        <Tooltip content={`Download ${logFileOf(stream)}`} relationship="label">
          <Button
            disabled={!text}
            onClick={download}
            appearance="subtle"
            size="small"
            aria-label={`Download ${logFileOf(stream)}`}
            icon={<ArrowDownloadRegular aria-hidden className={layoutStyles.runLogsPanelIcon} />}
          />
        </Tooltip>
      </div>
      {log.data?.truncated ? (
        <p className={layoutStyles.runLogsPanelCaption2}>
          Showing the last 2 MB; line numbers count from there.
          {onOpenFile ? (
            <>
              {" "}
              <Button
                appearance="transparent"
                type="button"
                className={layoutStyles.runLogsPanelText}
                onClick={() => onOpenFile(logFileOf(stream))}
              >
                Open {logFileOf(stream)}
              </Button>
            </>
          ) : null}
        </p>
      ) : null}
      {log.error ? (
        <FailureMessage title="Could not load the attempt log">
          {apiErrorMessage(log.error, "Log request failed")}
        </FailureMessage>
      ) : !log.data ? (
        <p className={layoutStyles.runLogsPanelText4}>Loading logs…</p>
      ) : lines.length === 0 ? (
        <p className={layoutStyles.runLogsPanelText4}>Nothing in {STREAM_LABEL[stream]}.</p>
      ) : (
        <LogLines
          lines={lines}
          kinds={kinds}
          marked={marked}
          matches={matchSet}
          query={query}
          scrollRef={scrollRef}
          onScroll={onScroll}
        />
      )}
    </div>
  );
};
