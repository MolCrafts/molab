import { runLabel } from "@/app/runs/runTitle";
import { formatComponent, parseAttrs } from "./doc/blocks";
import type { KnowledgeClass } from "./knowledgeClass";

/**
 * The starting body of each class (L10 v3 templates): the MkDocs blocks and
 * `<molab-…>` components its page is made of. The page title is the document
 * name, so a skeleton has no `# Title`. `fillSkeleton` completes the
 * component lines the create form knows the answer to.
 */
export const DOC_SKELETON: Record<KnowledgeClass, string> = {
  Note: "",
  Goal: [
    "## Outcome",
    "",
    "## Acceptance criteria",
    "",
    "## Verification",
    "",
    "## Constraints",
    "",
    "## Evidence and blockers",
    "",
  ].join("\n"),
  Literature: [
    "::molab-citation",
    "",
    '??? abstract "Abstract"',
    "    Paste the abstract.",
    "",
    "## Key points",
    "",
    "- ",
    "",
    "## Notes",
    "",
  ].join("\n"),
  Report: [
    '!!! failure "What failed"',
    "    One sentence: what failed, where, after how long.",
    "",
    "::molab-run-ref",
    "",
    "## Evidence",
    "",
    "::molab-log",
    "",
    "## Cause",
    "",
    "## Remedy",
    "",
    "- [ ] ",
    "",
  ].join("\n"),
  Finding: [
    '!!! success "Claim"',
    "    The result, as one sentence.",
    "",
    "## Evidence",
    "",
    "::molab-run-ref",
    "",
    "## Holds under",
    "",
    "## Builds on",
    "",
  ].join("\n"),
  Observation: [
    "What was seen.",
    "",
    "## Seen in",
    "",
    "::molab-run-ref",
    "",
    "## Untested",
    "",
    '!!! warning "Not yet tested"',
    "    What this has not been checked against.",
    "",
  ].join("\n"),
  Hypothesis: [
    '!!! question "Claim"',
    "    One testable claim, as one sentence.",
    "",
    "## Would support it",
    "",
    "## Would refute it",
    "",
    "## Builds on",
    "",
  ].join("\n"),
  Plan: [
    '!!! abstract "Question"',
    "    What this plan asks, in one sentence.",
    "",
    "## Scope",
    "",
    "## Constraints",
    "",
    "## Builds on",
    "",
  ].join("\n"),
  Roadmap: [
    '!!! abstract "Order"',
    "    Why the stages run in this order.",
    "",
    "## Builds on",
    "",
  ].join("\n"),
  Todo: ["## Notes", ""].join("\n"),
  Milestone: ["## Evidence so far", "", "## Builds on", ""].join("\n"),
  Manuscript: [
    "\\documentclass{article}",
    "\\begin{document}",
    "",
    "\\section{Introduction}",
    "",
    "\\bibliographystyle{unsrt}",
    "\\bibliography{references}",
    "\\end{document}",
    "",
  ].join("\n"),
  Decision: [
    '!!! note "Decision"',
    "    What was chosen, as one sentence.",
    "",
    "## Decided by",
    "",
    "## Why",
    "",
    "## Alternatives considered",
    "",
  ].join("\n"),
};

/** A bare run line a template leaves for the form to fill. */
const RUN_LINE = /^::molab-(run-ref|log)\s*$/m;

export interface SkeletonFacts {
  /** The run a sourced document cites (`molab:` ref). */
  sourceRef?: string | null;
  /** A Literature document's citation fields. */
  citation?: Partial<Record<"title" | "authors" | "year" | "venue" | "doi" | "url", string>>;
}

/** Bare component lines the form can complete: the source run, the citation. */
export const fillSkeleton = (body: string, facts: SkeletonFacts): string =>
  body
    .split("\n")
    .map((line) => {
      if (facts.sourceRef && RUN_LINE.test(line)) {
        const name = line.trim().slice(2);
        return formatComponent(
          name,
          name === "molab-log" ? { run: facts.sourceRef } : { ref: facts.sourceRef },
        );
      }
      if (facts.citation && /^::molab-citation\s*$/.test(line)) {
        const attrs = Object.fromEntries(
          Object.entries(facts.citation).filter((entry): entry is [string, string] =>
            Boolean(entry[1]),
          ),
        );
        return formatComponent("molab-citation", attrs);
      }
      return line;
    })
    .join("\n");

/** A class whose template names a source run (a bare run line the form fills in). */
export const namesSourceRun = (cls: KnowledgeClass): boolean => RUN_LINE.test(DOC_SKELETON[cls]);

export interface HostRun {
  id: string;
  label: string;
  ref: string;
}

/** Runs that can source a document created on *hostPath*. An empty host is the workspace. */
export const runsForHost = (
  runs: { id: string; name: string; path: string; ref?: string }[],
  hostPath: string,
): HostRun[] =>
  runs.flatMap((run) => {
    if (!run.ref) return [];
    if (hostPath && run.path !== hostPath && !run.path.startsWith(`${hostPath}/`)) return [];
    return [{ id: run.id, label: runLabel(run), ref: run.ref }];
  });

const COMPONENT_LINE = /^::(molab-[a-z][a-z0-9-]*)(?:\{(.*)\})?\s*$/;

const escapeAttr = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * A markdown body as the body of an HTML document (L10): prose runs wrapped in
 * `<molab-markdown>`, each component line as its element. Blank runs between
 * blocks are dropped.
 */
export const toHtmlBody = (markdown: string): string => {
  const out: string[] = [];
  let prose: string[] = [];
  const flush = (): void => {
    const text = prose.join("\n").replace(/^\n+|\n+$/g, "");
    if (text.trim()) out.push("<molab-markdown>", text, "</molab-markdown>");
    prose = [];
  };
  for (const line of markdown.split("\n")) {
    const match = line.match(COMPONENT_LINE);
    if (!match?.[1]) {
      prose.push(line);
      continue;
    }
    flush();
    const attrs = Object.entries(parseAttrs(match[2] ?? ""))
      .map(([key, value]) => ` ${key}="${escapeAttr(value)}"`)
      .join("");
    out.push(`<${match[1]}${attrs}></${match[1]}>`);
  }
  flush();
  return out.join("\n");
};
