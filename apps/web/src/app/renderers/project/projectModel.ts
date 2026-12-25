// What a project's Knowledge tab lists, derived without React.

/**
 * The documents that live in the project: hosted on the project, on one of its
 * experiments, or on one of its runs. Hosts are matched on the paths the server
 * reported for those entities; no path is composed.
 */
export const projectDocsOf = <T extends { hostPath?: string }>(
  notes: readonly T[],
  hostPaths: Iterable<string>,
): T[] => {
  const hosts = new Set([...hostPaths].filter(Boolean));
  return notes.filter((note) => hosts.has(note.hostPath ?? ""));
};
