import { Button, Input, makeStyles, shorthands, Tooltip, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";

/**
 * The head of a knowledge page (L10), as MkDocs Material draws it: tag pills
 * above a light 34px title, then one muted line — the class word in the class
 * accent, then the document's status and its version switcher. Tags are added
 * with + and removed with the ✕ a pill shows on hover.
 */

import { AddRegular, DismissRegular } from "@fluentui/react-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type JSX, type KeyboardEvent, type ReactNode, useState } from "react";
import { knowledgeApi } from "@/api";
import { knowledgeKeys } from "../queries";

const useLayoutStyles = makeStyles({
  row: {
    display: "inline-flex",
    height: ui.row.compact,
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground2,
    paddingInline: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorBrandForegroundLink,
  },
  button: {
    marginRight: `calc(-1 * ${tokens.spacingHorizontalXS})`,
    display: "none",
    width: ui.glyph.regular,
    height: ui.glyph.regular,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tokens.borderRadiusCircular,
    "[data-hover-group]:hover &": {
      display: "inline-flex",
    },
    "&:focus-visible": {
      display: "inline-flex",
    },
  },
  icon: {
    width: ui.glyph.tiny,
    height: ui.glyph.tiny,
  },
  addTag: {
    display: "inline-flex",
    width: ui.row.compact,
    height: ui.row.compact,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: tokens.borderRadiusCircular,
    color: tokens.colorNeutralForeground2,
    "&:hover": {
      backgroundColor: tokens.colorBrandBackground2,
      color: tokens.colorBrandForegroundLink,
    },
  },
  tagAdderIcon: {
    width: ui.glyph.small,
    height: ui.glyph.small,
  },
  newTag: {
    height: ui.row.compact,
    width: ui.column.readout,
    borderRadius: tokens.borderRadiusCircular,
    ...shorthands.borderStyle("solid"),
    ...shorthands.borderWidth(ui.marker.hairline),
    ...shorthands.borderColor(tokens.colorNeutralStroke1),
    backgroundColor: tokens.colorNeutralBackground1,
    paddingInline: tokens.spacingHorizontalM,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  header: {
    marginBottom: tokens.spacingVerticalXXL,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalM,
  },
  docHeaderRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  column: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingHorizontalXS,
  },
  h1: {
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightSemibold,
  },
  docHeaderRow2: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground2,
  },
  text: {
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorBrandForegroundLink,
  },
});

const TagPill = ({
  tag,
  onRemove,
}: {
  tag: string;
  onRemove: (() => void) | null;
}): JSX.Element => {
  const layoutStyles = useLayoutStyles();
  return (
    <span className={layoutStyles.row}>
      #{tag}
      {onRemove ? (
        <Tooltip content={`Remove tag ${tag}`} relationship="label">
          <Button
            appearance="transparent"
            type="button"
            aria-label={`Remove tag ${tag}`}
            onClick={onRemove}
            className={layoutStyles.button}
          >
            <DismissRegular aria-hidden className={layoutStyles.icon} />
          </Button>
        </Tooltip>
      ) : null}
    </span>
  );
};

const TagAdder = ({ onAdd }: { onAdd: (tag: string) => void }): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const commit = (): void => {
    const tag = value.trim().replace(/^#/, "");
    if (tag) onAdd(tag);
    setValue("");
    setOpen(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter") commit();
    if (event.key === "Escape") {
      setValue("");
      setOpen(false);
    }
  };
  if (!open) {
    return (
      <Tooltip content="Add tag" relationship="label">
        <Button
          appearance="transparent"
          type="button"
          aria-label="Add tag"
          onClick={() => setOpen(true)}
          className={layoutStyles.addTag}
        >
          <AddRegular aria-hidden className={layoutStyles.tagAdderIcon} />
        </Button>
      </Tooltip>
    );
  }
  return (
    <Input
      appearance="underline"
      autoFocus
      aria-label="New tag"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={commit}
      className={layoutStyles.newTag}
    />
  );
};

export interface DocHeaderProps {
  relPath: string;
  title: string;
  cls: string;
  status: string | null;
  tags: readonly string[];
  writable: boolean;
  /** The version switcher, after the status in the class line. */
  versions?: ReactNode;
}

export const DocHeader = ({
  relPath,
  title,
  cls,
  status,
  tags,
  writable,
  versions = null,
}: DocHeaderProps): JSX.Element => {
  const layoutStyles = useLayoutStyles();

  const queryClient = useQueryClient();
  const setTags = useMutation({
    mutationFn: (next: string[]) => knowledgeApi.updateDocMeta(relPath, { tags: next }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: knowledgeKeys.lists() }),
  });
  const pending = setTags.isPending && setTags.variables ? setTags.variables : tags;
  const remove = (tag: string): void => setTags.mutate(pending.filter((item) => item !== tag));
  const add = (tag: string): void => {
    if (!pending.includes(tag)) setTags.mutate([...pending, tag]);
  };

  return (
    <header className={layoutStyles.header}>
      {pending.length > 0 || writable ? (
        <div className={layoutStyles.docHeaderRow}>
          {pending.map((tag) => (
            <TagPill key={tag} tag={tag} onRemove={writable ? () => remove(tag) : null} />
          ))}
          {writable ? <TagAdder onAdd={add} /> : null}
        </div>
      ) : null}
      <div className={layoutStyles.column}>
        <h1 className={layoutStyles.h1}>{title}</h1>
        <p className={layoutStyles.docHeaderRow2}>
          <span className={layoutStyles.text}>{cls}</span>
          {status ? (
            <>
              <span aria-hidden>·</span>
              <span>{status}</span>
            </>
          ) : null}
          {versions ? (
            <>
              <span aria-hidden>·</span>
              {versions}
            </>
          ) : null}
        </p>
      </div>
      {setTags.isError ? (
        <ErrorBar
          sentence="Could not save the document tags."
          detail={
            setTags.error instanceof Error ? setTags.error.message : "Couldn't save the tags."
          }
        />
      ) : null}
    </header>
  );
};
