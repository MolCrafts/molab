/** An attempt's files as a tree: outputs by task, logs and metrics, records. */

import {
  Body1Strong,
  makeStyles,
  Tree,
  TreeItem,
  TreeItemLayout,
  tokens,
} from "@fluentui/react-components";
import {
  BracesRegular,
  CubeRegular,
  DataTrendingRegular,
  DocumentTableRegular,
  DocumentTextRegular,
  type FluentIcon,
  FolderRegular,
  ImageRegular,
} from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import { Muted } from "@/app/components/entity/view";
import { workbenchLayout } from "@/app/layout/workbenchLayoutStyles";
import { formatBytes } from "@/lib/format-bytes";
import { isStructurePreviewName } from "@/lib/structure-files";
import { type FileBranch, fileName, type ListedFile, viewOf } from "./filesModel";

const useStyles = makeStyles({
  folder: workbenchLayout.truncatedLabel,
  selected: { backgroundColor: tokens.colorNeutralBackground1Selected },
});

const iconOf = (path: string): FluentIcon => {
  if (/\.jsonl$/i.test(path)) return DataTrendingRegular;
  if (/\.json$/i.test(path)) return BracesRegular;
  if (isStructurePreviewName(path)) return CubeRegular;
  const view = viewOf(path);
  if (view === "table") return DocumentTableRegular;
  return view === "image" ? ImageRegular : DocumentTextRegular;
};

export const FileTree = ({
  branches,
  selected,
  onSelect,
}: {
  branches: readonly FileBranch<ListedFile>[];
  selected: string | null;
  onSelect: (path: string) => void;
}): JSX.Element => {
  const styles = useStyles();
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  const all = branches.flatMap((branch) => [
    branch.key,
    ...branch.folders.map((folder) => `${branch.key}/${folder.name}`),
  ]);
  const leaf = (file: ListedFile): JSX.Element => {
    const Icon = iconOf(file.relPath);
    const on = file.relPath === selected;
    return (
      <TreeItem
        key={file.relPath}
        itemType="leaf"
        value={file.relPath}
        aria-current={on ? "true" : undefined}
        onClick={() => onSelect(file.relPath)}
      >
        <TreeItemLayout
          className={on ? styles.selected : undefined}
          iconBefore={<Icon />}
          aside={<Muted>{formatBytes(file.size)}</Muted>}
          title={file.relPath}
        >
          {fileName(file.relPath)}
        </TreeItemLayout>
      </TreeItem>
    );
  };
  return (
    <Tree
      size="small"
      aria-label="Files"
      openItems={all.filter((value) => !closed.has(value))}
      onOpenChange={(_, data) =>
        setClosed(new Set(all.filter((value) => !data.openItems.has(value))))
      }
    >
      {branches.map((branch) => (
        <TreeItem key={branch.key} itemType="branch" value={branch.key}>
          <TreeItemLayout>
            <Body1Strong>{branch.label}</Body1Strong>
          </TreeItemLayout>
          <Tree>
            {branch.folders.map((folder) => (
              <TreeItem key={folder.name} itemType="branch" value={`${branch.key}/${folder.name}`}>
                <TreeItemLayout
                  main={{ className: styles.folder }}
                  iconBefore={<FolderRegular />}
                  title={folder.name}
                >
                  {folder.name}
                </TreeItemLayout>
                <Tree>{folder.files.map(leaf)}</Tree>
              </TreeItem>
            ))}
            {branch.files.map(leaf)}
            {branch.folders.length + branch.files.length === 0 && (
              <TreeItem itemType="leaf" value={`${branch.key}:none`}>
                <TreeItemLayout>
                  <Muted>None yet</Muted>
                </TreeItemLayout>
              </TreeItem>
            )}
          </Tree>
        </TreeItem>
      ))}
    </Tree>
  );
};
