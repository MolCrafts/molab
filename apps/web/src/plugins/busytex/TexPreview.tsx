import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useCallback, useEffect, useRef, useState } from "react";
import { WorkbenchOperationState } from "@/components/workbench";
import type { FilePreviewContentProps } from "@/lib/file-preview-plugins";
import { ui } from "@/lib/ui-tokens";
import { type CompileResult, compileTex } from "./engine";
import { loadManuscriptFiles } from "./load-manuscript";
import { logSummary } from "./log";

const useLayoutStyles = makeStyles({
  column: {
    display: "flex",
    height: "100%",
    minHeight: "0",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  workbenchOperationState: {
    minHeight: "0",
    flex: "1",
  },
  pre: {
    minHeight: "0",
    flex: "1",
    overflow: "auto",
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalM,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
  },
  iframe: {
    minHeight: "0",
    width: "100%",
    flex: "1",
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth("0"),
  },
  details: {
    flex: "none",
    borderTopStyle: "solid",
    borderTopWidth: ui.marker.hairline,
    ...shorthands.borderColor(tokens.colorNeutralStroke2),
  },
  summary: {
    cursor: "pointer",
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
  texPreviewPre: {
    maxHeight: ui.column.description,
    overflow: "auto",
    paddingInline: tokens.spacingHorizontalM,
    paddingBottom: tokens.spacingVerticalM,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

const COMPILE_DEBOUNCE_MS = ui.timing.debounce;

const pdfUrlFrom = (pdf: Uint8Array): string => {
  const copy = new Uint8Array(pdf);
  return URL.createObjectURL(new Blob([copy], { type: "application/pdf" }));
};

/**
 * Preview host for one `.tex` file. pdfLaTeX runs in a worker and the PDF
 * is shown here. The editor keeps feeding source as the user types, so the
 * compile is debounced and a superseded result is dropped.
 */
export const TexPreview = ({ content, name, path }: FilePreviewContentProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [phase, setPhase] = useState<"idle" | "running" | "ready" | "error">("idle");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [log, setLog] = useState("");
  const [detail, setDetail] = useState("");
  const pdfUrlRef = useRef<string | null>(null);

  const replacePdfUrl = useCallback((next: string | null): void => {
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    pdfUrlRef.current = next;
    setPdfUrl(next);
  }, []);

  useEffect(() => {
    if (content.trim().length === 0) {
      setPhase("idle");
      setLog("");
      setDetail("");
      replacePdfUrl(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPhase("running");
      void loadManuscriptFiles(content, path)
        .then((files) => compileTex(content, files))
        .then(
          (result: CompileResult) => {
            if (cancelled) return;
            setLog(result.log);
            if (result.pdf) {
              replacePdfUrl(pdfUrlFrom(result.pdf));
              setPhase("ready");
              setDetail("");
              return;
            }
            replacePdfUrl(null);
            setPhase("error");
            setDetail(logSummary(result.log));
          },
          (error: unknown) => {
            if (cancelled) return;
            const message = error instanceof Error ? error.message : "BusyTeX compile failed";
            replacePdfUrl(null);
            setPhase("error");
            setDetail(message);
            setLog(message);
          },
        );
    }, COMPILE_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [content, path, replacePdfUrl]);

  useEffect(() => {
    return () => {
      if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = null;
    };
  }, []);

  if (content.trim().length === 0) {
    return <WorkbenchOperationState kind="empty" title="Nothing to compile" />;
  }

  return (
    <div className={layoutStyles.column}>
      {phase === "running" ? (
        <WorkbenchOperationState
          kind="running"
          title="Compiling TeX…"
          detail="The engine stays loaded. The first compile fetches any package that is not in the basic set."
          className={layoutStyles.workbenchOperationState}
        />
      ) : null}
      {phase === "error" ? <ErrorBar sentence="Could not compile TeX." detail={detail} /> : null}
      {phase === "error" ? <pre className={layoutStyles.pre}>{content}</pre> : null}
      {phase === "ready" && pdfUrl ? (
        <iframe title={`TeX preview of ${name}`} src={pdfUrl} className={layoutStyles.iframe} />
      ) : null}
      {log && phase !== "running" ? (
        <details className={layoutStyles.details}>
          <summary className={layoutStyles.summary}>Engine log</summary>
          <pre className={layoutStyles.texPreviewPre}>{log}</pre>
        </details>
      ) : null}
    </div>
  );
};
