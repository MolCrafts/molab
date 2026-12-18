/**
 * How the Readers panel names what ingest can read: a reader's tag (whose
 * it is), the files it matched, and what it feeds. Pure.
 */

import type { MetricReaderRow, MetricReaderTestResponse } from "@/api/projects";
import { formatInteger } from "@/lib/format";

/** molab's own metrics WAL, contributed like any other format. */
const MOLAB_FORMAT = "mlp_jsonl";

/** The reader's name in the list: molab's own WAL reads as "molab metrics". */
export const readerName = (row: MetricReaderRow): string =>
  row.kind === "builtin" && row.format === MOLAB_FORMAT ? "molab metrics" : row.name;

/** Whose reader it is: Project, Built-in (molab's own), or the package that ships it. */
export const readerTag = (row: MetricReaderRow): string => {
  if (row.kind === "project") return "Project";
  if (row.format === MOLAB_FORMAT) return "Built-in";
  const pkg = row.source.split(/[.:]/)[0];
  return pkg || "Built-in";
};

const plural = (count: number, one: string, many: string): string =>
  `${formatInteger(count)} ${count === 1 ? one : many}`;

/** "406 files"; a reader that matches nothing reads plainly "0 files". */
export const filesText = (count: number | null | undefined): string =>
  plural(count ?? 0, "file", "files");

/** "42 unreadable" when some matched files were refused; else "". */
export const unreadableText = (count: number | null | undefined): string =>
  count ? `${formatInteger(count)} unreadable` : "";

/** What a reader feeds: molab's WAL is fixed text, the rest name their series. */
export const feedsText = (
  row: MetricReaderRow,
  test: MetricReaderTestResponse | null | undefined,
): string => {
  if (row.kind === "builtin" && row.format === MOLAB_FORMAT)
    return "Feeds series a workflow records with ctx.metrics";
  const series = test?.series ?? [];
  if (series.length === 0) return "";
  if (series.length <= 3) {
    const head = series.slice(0, -1).join(", ");
    return `Feeds ${head ? `${head} and ` : ""}${series.at(-1)}`;
  }
  return `Feeds ${series.slice(0, 2).join(", ")} and ${series.length - 2} more series`;
};

/** The test's first sentence: "19 of 61 files read." */
export const testSummary = (test: MetricReaderTestResponse): string => {
  if (test.error) return test.error;
  const matched = test.matched ?? 0;
  if (matched === 0) return "No file matches its patterns yet.";
  return `${formatInteger(test.read ?? 0)} of ${filesText(matched)} read.`;
};

/** The command that registers a reader from a terminal, as `molab project readers add` spells it. */
export const addCommand = (input: {
  file: string;
  cls: string;
  name: string;
  patterns: readonly string[];
  project: string;
}): string => {
  const file = input.file || "work/readers/my_reader.py";
  const cls = input.cls || "MyReader";
  const name = input.name || "my_reader";
  const patterns = (input.patterns.length ? input.patterns : ["**/*.log"])
    .map((pattern) => ` --pattern '${pattern}'`)
    .join("");
  return `molab project readers add ${file}:${cls} --name ${name}${patterns} -p ${input.project}`;
};

/** The registration name a file suggests: `work/readers/md_log.py` → `md_log`. */
export const nameFromFile = (file: string): string => {
  const base = file.split("/").pop() ?? "";
  return base.replace(/\.py$/, "").replace(/[^A-Za-z0-9_.-]+/g, "_");
};

/** Patterns another reader already uses: flagged before the reader is added. */
export const takenPatterns = (
  rows: readonly MetricReaderRow[],
  patterns: readonly string[],
): { pattern: string; reader: string }[] =>
  patterns.flatMap((pattern) => {
    const owner = rows.find((row) => (row.patterns ?? []).includes(pattern));
    return owner ? [{ pattern, reader: readerName(owner) }] : [];
  });

/**
 * A file path short enough to read beside its reason: from the experiment
 * down, a run's long parameter directory folded, "peo-gen0/runs/…/executions/e01/run.log".
 */
export const shortPath = (path: string): string =>
  path.replace(/^projects\/[^/]+\/experiments\//, "").replace(/\/runs\/[^/]+\//, "/runs/…/");
