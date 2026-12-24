/** The files MolPlot reads and the quantities in each; a check draws one. */

import {
  makeStyles,
  Tree,
  TreeItem,
  TreeItemLayout,
  type TreeSelectionValue,
} from "@fluentui/react-components";
import {
  DataTrendingRegular,
  DocumentTableRegular,
  type FluentIcon,
  ImageRegular,
} from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import { Muted } from "@/app/components/entity/view";
import { isTableFile } from "./table-series";
import type { FileSeries } from "./use-molplot-figure";

const iconOf = (file: FileSeries): FluentIcon => {
  if (file.figure) return ImageRegular;
  return isTableFile({ name: file.path }) ? DocumentTableRegular : DataTrendingRegular;
};

/** Ids a tree item stands for: a file's series, or itself. */
const idsOf = (file: FileSeries): string[] =>
  file.figure ? [file.path] : file.series.map((item) => item.id);

const useStyles = makeStyles({
  name: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
});

export const SeriesTree = ({
  files,
  checked,
  onCheck,
}: {
  files: readonly FileSeries[];
  checked: ReadonlySet<string>;
  onCheck: (checked: ReadonlySet<string>) => void;
}): JSX.Element => {
  const styles = useStyles();
  // Files arrive as they are read, each open until it is closed.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const fileItems = files.flatMap((file): [string, TreeSelectionValue][] => {
    const ids = idsOf(file);
    const count = ids.filter((id) => checked.has(id)).length;
    if (count === 0) return [];
    return [[file.path, count === ids.length ? true : "mixed"]];
  });
  const items = new Map<string, TreeSelectionValue>([
    ...[...checked].map((id): [string, TreeSelectionValue] => [id, true]),
    ...fileItems,
  ]);
  const check = (value: string, on: boolean): void => {
    const file = files.find((item) => item.path === value);
    const ids = file ? idsOf(file) : [value];
    onCheck(new Set(on ? [...checked, ...ids] : [...checked].filter((id) => !ids.includes(id))));
  };
  return (
    <Tree
      size="small"
      aria-label="Series"
      selectionMode="multiselect"
      checkedItems={items}
      onCheckedChange={(_, data) => check(String(data.value), data.checked === true)}
      openItems={files.map((file) => file.path).filter((path) => !closed.has(path))}
      onOpenChange={(_, data) => {
        const path = String(data.value);
        setClosed((current) =>
          data.open
            ? new Set([...current].filter((item) => item !== path))
            : new Set([...current, path]),
        );
      }}
    >
      {files.map((file) => {
        const Icon = iconOf(file);
        const layout = (
          <TreeItemLayout
            iconBefore={<Icon />}
            aside={file.error ? <Muted title={file.error}>unreadable</Muted> : undefined}
          >
            {file.label}
          </TreeItemLayout>
        );
        if (file.series.length === 0)
          return (
            <TreeItem key={file.path} itemType="leaf" value={file.path}>
              {layout}
            </TreeItem>
          );
        return (
          <TreeItem key={file.path} itemType="branch" value={file.path}>
            {layout}
            <Tree>
              {file.series.map((item) => (
                <TreeItem key={item.id} itemType="leaf" value={item.id}>
                  <TreeItemLayout main={{ className: styles.name }}>
                    <span title={item.label}>{item.label}</span>
                  </TreeItemLayout>
                </TreeItem>
              ))}
            </Tree>
          </TreeItem>
        );
      })}
    </Tree>
  );
};
