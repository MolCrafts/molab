/** A document's tags: added with +, removed with the ✕ of a tag. */

import {
  Button,
  Input,
  makeStyles,
  Tag,
  TagGroup,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { AddRegular } from "@fluentui/react-icons";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type JSX, type KeyboardEvent, useState } from "react";
import { knowledgeApi } from "@/api";
import { ui } from "@/lib/ui-tokens";
import { knowledgeKeys } from "../queries";

const useStyles = makeStyles({
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
  },
  group: { flexWrap: "wrap", rowGap: tokens.spacingVerticalXS },
  input: { width: ui.column.readout },
});

const TagAdder = ({ onAdd }: { onAdd: (tag: string) => void }): JSX.Element => {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const close = (): void => {
    setValue("");
    setOpen(false);
  };
  const commit = (): void => {
    const tag = value.trim().replace(/^#/, "");
    if (tag) onAdd(tag);
    close();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") commit();
    if (event.key === "Escape") close();
  };
  return open ? (
    <Input
      size="small"
      appearance="underline"
      autoFocus
      aria-label="New tag"
      className={styles.input}
      value={value}
      onChange={(_, data) => setValue(data.value)}
      onKeyDown={onKeyDown}
      onBlur={commit}
    />
  ) : (
    <Tooltip content="Add tag" relationship="label">
      <Button
        size="small"
        appearance="subtle"
        icon={<AddRegular />}
        onClick={() => setOpen(true)}
      />
    </Tooltip>
  );
};

export const DocTags = ({
  relPath,
  tags,
  writable,
}: {
  relPath: string;
  tags: readonly string[];
  writable: boolean;
}): JSX.Element | null => {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const setTags = useMutation({
    mutationFn: (next: string[]) => knowledgeApi.updateDocMeta(relPath, { tags: next }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: knowledgeKeys.lists() }),
  });
  const shown = setTags.isPending ? setTags.variables : tags;
  if (shown.length === 0 && !writable) return null;
  return (
    <div className={styles.row}>
      {shown.length > 0 && (
        <TagGroup
          aria-label="Tags"
          size="small"
          className={styles.group}
          onDismiss={(_, data) => setTags.mutate(shown.filter((tag) => tag !== data.value))}
        >
          {shown.map((tag) => (
            <Tag
              key={tag}
              value={tag}
              dismissible={writable}
              dismissIcon={{ "aria-label": `Remove tag ${tag}` }}
            >
              {tag}
            </Tag>
          ))}
        </TagGroup>
      )}
      {writable && (
        <TagAdder onAdd={(tag) => !shown.includes(tag) && setTags.mutate([...shown, tag])} />
      )}
      {setTags.error && (
        <ErrorBar sentence="Could not save the document tags." detail={setTags.error.message} />
      )}
    </div>
  );
};
