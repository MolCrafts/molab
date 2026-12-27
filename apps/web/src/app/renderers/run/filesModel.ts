/** An attempt's files as a person looks for them: what it made, what it logged, the records. */

export interface ListedFile {
  relPath: string;
  size?: number | null;
}

export interface FileFolder<File> {
  /** The path under the branch: a task for outputs. */
  name: string;
  files: File[];
}

export interface FileBranch<File> {
  key: "outputs" | "logs" | "records";
  label: string;
  folders: FileFolder<File>[];
  /** Files at the branch's top. */
  files: File[];
}

const BRANCHES = [
  { key: "outputs", label: "Outputs" },
  { key: "logs", label: "Logs and metrics" },
  { key: "records", label: "Records" },
] as const;

const OUTPUT = /^out\//;

const branchOf = (path: string): FileBranch<never>["key"] => {
  if (OUTPUT.test(path)) return "outputs";
  if (path.startsWith("jobs/")) return "records";
  return /(\.log|\.jsonl|(^|\/)(stdout|stderr|traceback\.txt))$/.test(path) ? "logs" : "records";
};

export const fileName = (path: string): string => path.split("/").pop() ?? path;

/** The three branches, always present, with the files whose path contains `query`. */
export const fileBranches = <File extends ListedFile>(
  files: readonly File[],
  query = "",
): FileBranch<File>[] => {
  const needle = query.trim().toLowerCase();
  const shown = files
    .filter((file) => file.relPath.toLowerCase().includes(needle))
    .sort((a, b) => a.relPath.localeCompare(b.relPath));
  return BRANCHES.map(({ key, label }) => {
    const placed = shown
      .filter((file) => branchOf(file.relPath) === key)
      .map((file) => {
        const path = key === "outputs" ? file.relPath.replace(OUTPUT, "") : file.relPath;
        return { file, folder: path.split("/").slice(0, -1).join("/") };
      });
    const names = [...new Set(placed.map(({ folder }) => folder).filter(Boolean))].sort();
    return {
      key,
      label,
      folders: names.map((name) => ({
        name,
        files: placed.filter(({ folder }) => folder === name).map(({ file }) => file),
      })),
      files: placed.filter(({ folder }) => !folder).map(({ file }) => file),
    };
  });
};

/** The task that wrote an output; null for a log or a record. */
export const taskOf = (path: string): string | null =>
  OUTPUT.test(path) && path.split("/").length > 2 ? (path.split("/")[1] ?? null) : null;

/** The log an attempt opens on: stdout, else molab's run log, else its first file. */
export const preferredLog = (files: readonly ListedFile[]): string | null =>
  files.find((file) => /(^|\/)stdout(\.log)?$/.test(file.relPath))?.relPath ??
  files.find((file) => file.relPath === "run.log")?.relPath ??
  files[0]?.relPath ??
  null;

export type FileView = "table" | "image" | "text";

export const viewOf = (path: string): FileView => {
  if (/\.(csv|tsv)$/i.test(path)) return "table";
  return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(path) ? "image" : "text";
};
