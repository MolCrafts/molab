/**
 * Where a series belongs, read from its key and the task that wrote it: the
 * group it is listed under, the quantity its chart shows, and which line of
 * that chart it is.
 *
 * - A dataset split (`train/loss`, `eval/loss`) is a line of its quantity.
 * - A task (`tags.task`) is the group. Prefixes that repeat one another's
 *   quantities inside a task (`replica_1/pressure`, `replica_2/pressure`) are
 *   lines; any other prefix stays part of the quantity (`energy/kinetic`).
 * - With no task, the prefix is the group (`melt/pressure`).
 *
 * Every Metrics tab and MolPlot read addresses here, so a metric has one name
 * everywhere, and a pin made on a run is found again on its project.
 */

export interface MetricAddress {
  /** Task or prefix; "" for a plain key. */
  group: string;
  quantity: string;
  /** Names the line among those of one quantity; null when it is the only one. */
  line: string | null;
}

/** Dataset splits a key may be prefixed with. */
const SPLIT = /^(train|eval|val|valid|validation|test)$/i;

export const isSplit = (line: string | null): boolean => line !== null && SPLIT.test(line);

/** A metric's name across runs and pages: `produce/pressure`. */
export const metricId = ({ group, quantity }: Pick<MetricAddress, "group" | "quantity">): string =>
  group ? `${group}/${quantity}` : quantity;

const splitKey = (key: string): [prefix: string | null, rest: string] => {
  const slash = key.indexOf("/");
  return slash > 0 && slash < key.length - 1
    ? [key.slice(0, slash), key.slice(slash + 1)]
    : [null, key];
};

/** Prefixes of one task that carry the same quantities as another prefix of it. */
const parallelPrefixes = (keys: readonly string[]): ReadonlySet<string> => {
  const names = new Map<string, string[]>();
  for (const key of keys) {
    const [prefix, rest] = splitKey(key);
    if (prefix) names.set(prefix, [...(names.get(prefix) ?? []), rest]);
  }
  const signature = (prefix: string): string => [...(names.get(prefix) ?? [])].sort().join("\n");
  const counts = new Map<string, number>();
  for (const prefix of names.keys())
    counts.set(signature(prefix), (counts.get(signature(prefix)) ?? 0) + 1);
  return new Set([...names.keys()].filter((prefix) => (counts.get(signature(prefix)) ?? 0) > 1));
};

/** The address of each series of one read, in input order. */
export const metricAddresses = (
  series: readonly { key: string; task?: string }[],
): MetricAddress[] => {
  const byTask = new Map<string, string[]>();
  for (const { key, task } of series)
    if (task) byTask.set(task, [...(byTask.get(task) ?? []), key]);
  const parallel = new Map([...byTask].map(([task, keys]) => [task, parallelPrefixes(keys)]));
  return series.map(({ key, task }) => {
    const [prefix, rest] = splitKey(key);
    if (prefix && SPLIT.test(prefix)) return { group: task ?? "", quantity: rest, line: prefix };
    if (!task) return { group: prefix ?? "", quantity: rest, line: null };
    if (prefix === task) return { group: task, quantity: rest, line: null };
    if (prefix && parallel.get(task)?.has(prefix))
      return { group: task, quantity: rest, line: prefix };
    return { group: task, quantity: key, line: null };
  });
};
