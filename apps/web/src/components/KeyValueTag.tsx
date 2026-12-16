/**
 * The one key/value chip: a parameter, a facet, a group. Every surface spells
 * a pair the same way — `name = value` — in a stock Fluent Tag, so a run's
 * parameters read identically on the run page, the experiment page and a
 * metric grouping.
 */

import { Tag } from "@fluentui/react-components";
import type { JSX } from "react";

/** `name = value`; a pair without a value is its name alone. */
export const formatKeyValue = (name: string, value?: string | null): string =>
  value === undefined || value === null || value === "" ? name : `${name} = ${value}`;

export interface KeyValueTagProps {
  name: string;
  /** Omit for a bare name (a swept axis whose values are elsewhere). */
  value?: string | null;
  /** Hover text when the chip alone does not say it all ("3 values"). */
  title?: string;
}

export const KeyValueTag = ({ name, value, title }: KeyValueTagProps): JSX.Element => {
  const text = formatKeyValue(name, value);
  return (
    <Tag size="small" appearance="outline" title={title ?? text}>
      {text}
    </Tag>
  );
};
