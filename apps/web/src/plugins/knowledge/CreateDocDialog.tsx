import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Label,
  makeStyles,
  Select,
  Textarea,
  tokens,
} from "@fluentui/react-components";
import { type JSX, useEffect, useRef, useState } from "react";
import type { DocCreateRequest } from "@/api/generated/models/DocCreateRequest";
import { ChoiceToggle } from "@/app/components/entity";
import { handleDialogFormKey } from "@/components/dialog/dialogKeys";
import { FailureMessage } from "@/components/FailureMessage";

import {
  DOC_SKELETON,
  fillSkeleton,
  type HostRun,
  namesSourceRun,
  toHtmlBody,
} from "./docTemplates";
import { KNOWLEDGE_CLASSES, type KnowledgeClass } from "./knowledgeClass";

const useLayoutStyles = makeStyles({
  grid: {
    display: "grid",
    gap: tokens.spacingHorizontalM,
  },
  createDocDialogGrid: {
    display: "grid",
    gap: tokens.spacingHorizontalS,
  },
  caption: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground2,
  },
});

export type DocFormat = "md" | "html" | "tex";

export interface CreateDocInput {
  name: string;
  /** Stored as `<slug>.md` (frontmatter + markdown), `<slug>.html` (L10), or `<slug>.tex` (a Manuscript). */
  format: DocFormat;
  cls: DocCreateRequest.cls;
  body: string;
  /** `molab:` refs the document rests on; a sourced class given none names its host. */
  sources?: string[];
  /** The fields the class declares (a Literature's bibliography, a Milestone's criterion). */
  fields?: Record<string, unknown>;
}

/** The field a validation message belongs under. */
type ErrorField = "name" | "year" | "criterion";

interface FieldErrorState {
  field: ErrorField;
  message: string;
}

export const CreateDocDialog = ({
  open,
  runs,
  busy = false,
  error = null,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  runs: HostRun[];
  busy?: boolean;
  error?: string | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: CreateDocInput) => Promise<void>;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [cls, setCls] = useState<KnowledgeClass>("Note");
  const [name, setName] = useState("");
  const [format, setFormat] = useState<DocFormat>("md");
  const [body, setBody] = useState("");
  const [sourceRef, setSourceRef] = useState("");
  const [title, setTitle] = useState("");
  const [authors, setAuthors] = useState("");
  const [year, setYear] = useState("");
  const [doi, setDoi] = useState("");
  const [venue, setVenue] = useState("");
  const [url, setUrl] = useState("");
  const [criterion, setCriterion] = useState("");
  const [localError, setLocalError] = useState<FieldErrorState | null>(null);
  const runsRef = useRef(runs);
  runsRef.current = runs;

  useEffect(() => {
    if (!open) return;
    const list = runsRef.current;
    setCls("Note");
    setFormat("md");
    setName("");
    setBody("");
    setSourceRef(list[0]?.ref ?? "");
    setTitle("");
    setAuthors("");
    setYear("");
    setDoi("");
    setVenue("");
    setUrl("");
    setCriterion("");
    setLocalError(null);
  }, [open]);

  const runSourced = namesSourceRun(cls);

  const submit = async (): Promise<void> => {
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError({ field: "name", message: "Name required." });
      return;
    }
    const yearNumber = year.trim() ? Number(year) : undefined;
    if (year.trim() && !Number.isInteger(yearNumber)) {
      setLocalError({ field: "year", message: "Year must be a whole number." });
      return;
    }
    if (cls === "Milestone" && !criterion.trim()) {
      setLocalError({ field: "criterion", message: "Criterion required." });
      return;
    }
    setLocalError(null);
    const authorList = authors
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const filled = fillSkeleton(body, {
      sourceRef: runSourced ? sourceRef : null,
      citation:
        cls === "Literature"
          ? {
              title: title.trim(),
              authors: authorList.join(", "),
              year: year.trim(),
              venue: venue.trim(),
              doi: doi.trim(),
              url: url.trim(),
            }
          : undefined,
    });
    await onSubmit({
      name: trimmed,
      cls: cls as DocCreateRequest.cls,
      format,
      body: format === "html" ? toHtmlBody(filled) : filled,
      ...(runSourced && sourceRef ? { sources: [sourceRef] } : {}),
      ...(cls === "Literature"
        ? {
            fields: {
              title: title.trim() || undefined,
              authors: authorList.length > 0 ? authorList : undefined,
              year: yearNumber,
              doi: doi.trim() || undefined,
              venue: venue.trim() || undefined,
              url: url.trim() || undefined,
            },
          }
        : {}),
      ...(cls === "Milestone" ? { fields: { criterion: criterion.trim() } } : {}),
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!busy) onOpenChange(data.open);
      }}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) void submit();
          }}
          onKeyDown={(event) => handleDialogFormKey(event, false)}
        >
          <DialogBody>
            <DialogTitle>New document</DialogTitle>
            <DialogContent>
              <div className={layoutStyles.grid}>
                <div className={layoutStyles.createDocDialogGrid}>
                  <Label htmlFor="doc-class">Class</Label>
                  <Select
                    appearance="underline"
                    value={cls}
                    id="doc-class"
                    onChange={(_, { value }) => {
                      const next = value as KnowledgeClass;
                      setCls(next);
                      // A Manuscript is LaTeX and nothing else is.
                      if (next === "Manuscript") setFormat("tex");
                      else if (next === "Goal" || format === "tex") setFormat("md");
                      setBody(DOC_SKELETON[next]);
                      setLocalError(null);
                    }}
                  >
                    {KNOWLEDGE_CLASSES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </Select>
                </div>
                {cls !== "Manuscript" && cls !== "Goal" && (
                  <div className={layoutStyles.createDocDialogGrid}>
                    <Label>Format</Label>
                    <ChoiceToggle
                      label="Format"
                      value={format}
                      choices={[
                        { value: "md", label: "Markdown" },
                        { value: "html", label: "HTML" },
                      ]}
                      onChange={setFormat}
                    />
                  </div>
                )}
                <div className={layoutStyles.createDocDialogGrid}>
                  <Field
                    label="Name"
                    validationMessage={
                      localError?.field === "name" ? localError.message : undefined
                    }
                  >
                    <Input
                      appearance="underline"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Tg result"
                      disabled={busy}
                    />
                  </Field>
                </div>
                {runSourced && (
                  <div className={layoutStyles.createDocDialogGrid}>
                    <Label htmlFor="doc-source">Source run</Label>
                    {runs.length === 0 ? (
                      <p className={layoutStyles.caption}>This host has no run to cite yet.</p>
                    ) : (
                      <Select
                        appearance="underline"
                        value={sourceRef}
                        id="doc-source"
                        onChange={(_, data) => setSourceRef(data.value)}
                      >
                        {runs.map((run) => (
                          <option key={run.ref} value={run.ref}>
                            {run.label}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                )}
                {cls === "Literature" && (
                  <div className={layoutStyles.createDocDialogGrid}>
                    <Label htmlFor="doc-title">Title</Label>
                    <Input
                      appearance="underline"
                      id="doc-title"
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                    <Label htmlFor="doc-authors">Authors</Label>
                    <Input
                      appearance="underline"
                      id="doc-authors"
                      value={authors}
                      onChange={(event) => setAuthors(event.target.value)}
                      placeholder="Lin, Chen"
                    />
                    <Field
                      label="Year"
                      validationMessage={
                        localError?.field === "year" ? localError.message : undefined
                      }
                    >
                      <Input
                        appearance="underline"
                        value={year}
                        onChange={(event) => setYear(event.target.value)}
                        inputMode="numeric"
                      />
                    </Field>
                    <Label htmlFor="doc-doi">DOI</Label>
                    <Input
                      appearance="underline"
                      id="doc-doi"
                      value={doi}
                      onChange={(event) => setDoi(event.target.value)}
                    />
                    <Label htmlFor="doc-venue">Venue</Label>
                    <Input
                      appearance="underline"
                      id="doc-venue"
                      value={venue}
                      onChange={(event) => setVenue(event.target.value)}
                    />
                    <Label htmlFor="doc-url">URL</Label>
                    <Input
                      appearance="underline"
                      id="doc-url"
                      value={url}
                      onChange={(event) => setUrl(event.target.value)}
                    />
                  </div>
                )}
                {cls === "Milestone" && (
                  <div className={layoutStyles.createDocDialogGrid}>
                    <Field
                      label="Criterion"
                      validationMessage={
                        localError?.field === "criterion" ? localError.message : undefined
                      }
                    >
                      <Input
                        appearance="underline"
                        value={criterion}
                        onChange={(event) => setCriterion(event.target.value)}
                        placeholder="What must be true for the work to be accepted"
                        disabled={busy}
                      />
                    </Field>
                  </div>
                )}
                <div className={layoutStyles.createDocDialogGrid}>
                  <Label htmlFor="doc-body">Body</Label>
                  <Textarea
                    appearance="filled-lighter"
                    id="doc-body"
                    value={body}
                    rows={6}
                    onChange={(event) => setBody(event.target.value)}
                    disabled={busy}
                  />
                </div>
              </div>
              {error && (
                <FailureMessage title="Could not create the document">{error}</FailureMessage>
              )}
            </DialogContent>
            <DialogActions>
              <Button type="button" disabled={busy} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button appearance="primary" type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create document"}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
};
